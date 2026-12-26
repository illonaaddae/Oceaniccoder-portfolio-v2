// The admin dashboard's data access: every row of every container, read and
// write. (Azure Functions reserves routes starting with "admin", hence
// "manage".)
//
//   GET    /api/manage/{collection}       → { total, documents }
//          ?where={json}&orderBy=&dir=&limit=   same options as /api/data
//   GET    /api/manage/{collection}/{id}  → document, or 404
//   POST   /api/manage/{collection}       { fields } → 201 document
//   PATCH  /api/manage/{collection}/{id}  { fields } → document (merged)
//   DELETE /api/manage/{collection}/{id}  → 204
//
// Payments are create-only and invoices can't be deleted (405); neither is
// archived here (see refusedWrite in api/shared/adminData.js). A new invoice
// gets its number from the server (shared/invoices/numbers.js), whatever the
// body says.
//
// Admin only: the route is limited to the admin role in
// staticwebapp.config.json, and requireAdmin checks again here. Documents use
// the Appwrite shape ($id, $createdAt, $updatedAt), like /api/data.

const { getDatabase, newDocument, fromCosmos } = require("../shared/cosmos");
const { requireAdmin } = require("../shared/adminAuth");
const { createCosmosLocks } = require("../shared/locks");
const { createStandaloneInvoice } = require("../shared/invoices/numbers");
const { BadRequest, parseListQuery, sortRows } = require("../shared/publicData");
const {
  Invalid,
  isCollection,
  partitionField,
  writableFields,
  buildAdminQuery,
  isJsonRequest,
  refusedWrite,
} = require("../shared/adminData");
const { LINKS_PAGE_KEY, validateLinksPage } = require("../shared/linksPage");
// Looked up at call time (autoPublisher.refreshAfterSiteChange) so tests can spy on it.
const autoPublisher = require("../shared/cv/publish");

const HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };

// Collections the CV shows, and how its history names a change to each.
const SITE_TRIGGER = {
  projects: "a project",
  journey: "a job",
  education: "a degree",
  certifications: "a certificate",
};
const VERB = { POST: "Added", PATCH: "Edited", DELETE: "Deleted" };

/**
 * The CV change a write makes: the history's name for it and, for a project
 * or its case study, the project whose CV text the AI should write first.
 *
 * The admin saves a project in two requests, the project then its case study,
 * and marks the first `?cvText=later` when the second follows, so the AI runs
 * once, on all the facts. Deleting asks for no text: a project's case study is
 * deleted just before the project itself.
 */
function cvChange(method, collection, row, query) {
  if (collection === "project_case_studies")
    return method === "DELETE"
      ? { trigger: "Edited a project" }
      : { trigger: "Edited a project", projectId: row?.projectId };
  if (!Object.hasOwn(SITE_TRIGGER, collection)) return null;
  const trigger = `${VERB[method]} ${SITE_TRIGGER[collection]}`;
  const later = query?.cvText === "later";
  if (collection === "projects" && method !== "DELETE" && !later)
    return { trigger, projectId: row?.id };
  return { trigger };
}

/** After a successful write: update the public CV. The save stands either way. */
async function refreshCv(context, req, collection, row) {
  const change = cvChange(req.method, collection, row, req.query);
  if (!change) return;
  try {
    if (change.projectId)
      await autoPublisher.refreshAfterSiteChange(change.trigger, context.log, {
        projectId: change.projectId,
      });
    else await autoPublisher.refreshAfterSiteChange(change.trigger, context.log);
  } catch (err) {
    context.log.error("cv.publish failed", err?.message ?? String(err));
  }
}

function reply(context, status, body) {
  context.res = {
    status,
    headers: HEADERS,
    body: body === undefined ? "" : JSON.stringify(body),
  };
}

async function findById(container, id) {
  const { resources } = await container.items.query(buildAdminQuery({}, id)).fetchAll();
  return resources[0] || null;
}

module.exports = async function (context, req) {
  const auth = await requireAdmin(context, req);
  if (!auth.user) return reply(context, auth.status, { error: auth.error });

  const { collection, id } = context.bindingData || {};
  if (!isCollection(collection)) return reply(context, 404, { error: "Not found" });
  const refused = refusedWrite(req.method, collection, req.body);
  if (refused) return reply(context, 405, { error: refused });
  if ((req.method === "POST" || req.method === "PATCH") && !isJsonRequest(req)) {
    return reply(context, 415, { error: "Send JSON" });
  }

  try {
    const db = getDatabase();
    const container = db.container(collection);

    if (req.method === "GET" && !id) {
      const options = parseListQuery(req.query);
      const { resources } = await container.items.query(buildAdminQuery(options)).fetchAll();
      const sorted = sortRows(resources, options.orderBy, options.dir);
      const documents = (options.limit ? sorted.slice(0, options.limit) : sorted).map(fromCosmos);
      return reply(context, 200, { total: resources.length, documents });
    }

    if (req.method === "POST" && !id) {
      const doc = newDocument(writableFields(req.body));
      // Saved as checked: no unknown keys, links trimmed.
      if (collection === "settings" && doc.key === LINKS_PAGE_KEY) {
        doc.value = JSON.stringify(validateLinksPage(doc.value));
      }
      const resource =
        collection === "invoices"
          ? await createStandaloneInvoice(container, createCosmosLocks(db), doc)
          : (await container.items.create(doc)).resource;
      await refreshCv(context, req, collection, resource);
      return reply(context, 201, fromCosmos(resource));
    }

    if (!id) return reply(context, 405, { error: "Method not allowed" });
    const existing = await findById(container, id);
    if (!existing) return reply(context, 404, { error: "Not found" });
    const item = container.item(existing.id, existing[partitionField(collection)]);

    if (req.method === "GET") return reply(context, 200, fromCosmos(existing));

    if (req.method === "PATCH") {
      const updated = {
        ...existing,
        ...writableFields(req.body),
        updatedAt: new Date().toISOString(),
      };
      if (updated[partitionField(collection)] !== existing[partitionField(collection)]) {
        throw new Invalid(`${partitionField(collection)} can't be changed`);
      }
      // The server assigns invoice numbers; a rename could reuse a taken one.
      if (collection === "invoices" && updated.invoiceNumber !== existing.invoiceNumber) {
        throw new Invalid("invoiceNumber can't be changed");
      }
      if (collection === "settings" && [existing.key, updated.key].includes(LINKS_PAGE_KEY)) {
        if (updated.key !== existing.key) throw new Invalid("key can't be changed");
        updated.value = JSON.stringify(validateLinksPage(updated.value));
      }
      // Replace only if nobody else changed the row since we read it.
      const { resource } = await item.replace(updated, {
        accessCondition: { type: "IfMatch", condition: existing._etag },
      });
      await refreshCv(context, req, collection, resource);
      return reply(context, 200, fromCosmos(resource));
    }

    if (req.method === "DELETE") {
      await item.delete();
      await refreshCv(context, req, collection, existing);
      return reply(context, 204);
    }

    return reply(context, 405, { error: "Method not allowed" });
  } catch (err) {
    if (err instanceof Invalid || err instanceof BadRequest) {
      return reply(context, 400, { error: err.message });
    }
    if (err.code === 409) return reply(context, 409, { error: "That would create a duplicate." });
    if (err.code === 412) {
      return reply(context, 409, { error: "This item changed meanwhile. Reload and try again." });
    }
    context.log.error(`manage/${collection} ${req.method} failed:`, err.message);
    return reply(context, 500, { error: "Couldn't complete that" });
  }
};
