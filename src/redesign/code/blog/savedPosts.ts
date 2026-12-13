import type { BlogPost } from "@/types";

export type SavedPost = Pick<
  BlogPost,
  "title" | "slug" | "publishedAt" | "readTime" | "category" | "excerpt"
>;

/**
 * The three newest published posts on 2026-12-11. Home starts from these and
 * the live rows replace them. The blog list and post pages fall back to them
 * when the posts can't be loaded, so all three pages agree.
 */
export const SAVED_POSTS: SavedPost[] = [
  {
    title: "Nvidia is buying Hugging Face. I'm thinking about the free tier.",
    slug: "nvidia-is-buying-hugging-face-i-m-thinking-about-the-free-tier",
    publishedAt: "2026-09-02",
    readTime: "3 min read",
    category: "AI & Data",
    excerpt:
      "Almost everything I know about machine learning, I learned on hardware that could not run machine learning.",
  },
  {
    title: "I went looking for GADS 2026. Here's what I actually found.",
    slug: "i-went-looking-for-gads-2026-here-s-what-i-actually-found",
    publishedAt: "2026-09-01",
    readTime: "4 min read",
    category: "Tech News",
    excerpt:
      "Someone is going to send you a link to the Google Africa Developer Scholarship 2026 this week. It will have a deadline, an application form, and a page that looks close enough to official. I went looking for the source, because that's usually a five-minute job.",
  },
  {
    title: "The Command That Saved Me From Myself: git reflog",
    slug: "the-command-that-saved-me-from-myself-git-reflog",
    publishedAt: "2026-05-10",
    category: "Tutorial",
    excerpt:
      "There's a specific kind of silence that happens after you run git reset --hard on the wrong branch. Here's the command that almost always brings your work back.",
  },
];

/* A saved post in the shape the list and post pages use. It has no body and
   no real id, so nothing should count views or reactions against it. */
const asBlogPost = (post: SavedPost): BlogPost => ({
  ...post,
  $id: `saved:${post.slug}`,
  content: "",
});

/** The saved posts as list rows, for when the live list can't be loaded. */
export const savedPostRows = (): BlogPost[] => SAVED_POSTS.map(asBlogPost);

/** The saved post with this slug, if there is one. */
export const findSavedPost = (slug?: string): BlogPost | null => {
  const post = SAVED_POSTS.find((p) => p.slug === slug);
  return post ? asBlogPost(post) : null;
};
