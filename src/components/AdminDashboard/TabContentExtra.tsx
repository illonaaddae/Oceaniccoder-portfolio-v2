import React from "react";
import ClientWorkTab from "./tabs/ClientWorkTab";
import InvoicesTab from "./tabs/InvoicesTab";
import PaymentsTab from "./tabs/PaymentsTab";
import AnalyticsTab from "./tabs/AnalyticsTab";
import TrafficTab from "./tabs/Traffic/TrafficTab";
import FinanceTab from "./tabs/Finance/FinanceTab";
import CvTab from "./tabs/Cv/CvTab";
import { BookingsTab } from "./tabs/BookingsTab";
import { SettingsTab } from "./tabs/SettingsTab";
import { GalleryTab } from "./tabs/GalleryTab";
import { StorageCleanupTab } from "./tabs/StorageCleanupTab";
import { EducationTab } from "./tabs/EducationTab";
import { JourneyTab } from "./tabs/JourneyTab";
import { AboutTab } from "./tabs/AboutTab";
import BlogTab from "./tabs/BlogTab";
import { TestimonialsTab } from "./tabs/TestimonialsTab";
import EmailsTab from "./tabs/EmailsTab";
import QuotesTab from "./tabs/Quotes/QuotesTab";
import MaintenanceTab from "./tabs/Maintenance/MaintenanceTab";
import { draftFromInquiry } from "./tabs/Quotes/draftFromInquiry";
import { setPendingQuoteDraft, setPendingQuoteOpen } from "./tabs/Quotes/quoteHandoff";
import type { TabContentProps } from "./TabContentProps";

export const TabContentExtra: React.FC<TabContentProps> = (props) => {
  const { activeTab, theme, loading, isReadOnly } = props;
  return (
    <>
      {activeTab === "gallery" && (
        <GalleryTab
          theme={theme}
          loading={loading}
          gallery={props.filteredGallery}
          onShowForm={props.openNewGalleryImage}
          onEdit={props.openEditGalleryImage}
          onDelete={props.handleDeleteGalleryImage}
          onUpdateOrder={props.handleUpdateGalleryOrder}
          onToggleVisibility={props.handleToggleGalleryVisibility}
          isReadOnly={isReadOnly}
        />
      )}
      {activeTab === "education" && (
        <EducationTab
          theme={theme}
          loading={loading}
          education={props.filteredEducation}
          onShowForm={props.openNewEducation}
          onEdit={props.openEditEducation}
          onDelete={props.handleDeleteEducation}
          onReorder={props.handleReorderEducation}
          isReadOnly={isReadOnly}
        />
      )}
      {activeTab === "journey" && (
        <JourneyTab
          theme={theme}
          loading={loading}
          journey={props.filteredJourney}
          onShowForm={props.openNewJourney}
          onEdit={props.openEditJourney}
          onDelete={props.handleDeleteJourney}
          isReadOnly={isReadOnly}
        />
      )}
      {activeTab === "about" && (
        <AboutTab
          theme={theme}
          loading={loading}
          about={props.about}
          onSave={props.handleSaveAbout}
          isReadOnly={isReadOnly}
          onSuccess={props.showSuccess}
          onError={props.showError}
        />
      )}
      {activeTab === "blog" && (
        <BlogTab
          blogPosts={props.filteredBlogPosts}
          onAdd={props.handleAddBlogPost}
          onEdit={props.handleUpdateBlogPost}
          onDelete={props.handleDeleteBlogPost}
          loading={loading}
          theme={theme}
          isReadOnly={isReadOnly}
        />
      )}
      {activeTab === "testimonials" && (
        <TestimonialsTab
          theme={theme}
          loading={loading}
          testimonials={props.testimonials}
          onApprove={async (id) => {
            try {
              await props.handleUpdateTestimonial(id, { approved: true });
              props.showSuccess("Testimonial approved");
            } catch {
              props.showError("Failed to approve testimonial");
            }
          }}
          onDelete={async (id) => {
            try {
              await props.handleDeleteTestimonial(id);
              props.showSuccess("Testimonial deleted");
            } catch {
              props.showError("Failed to delete testimonial");
            }
          }}
          onEdit={(t) => {
            props.setEditingTestimonial(t);
            props.setShowTestimonialModal(true);
          }}
          onShowForm={() => {
            props.setEditingTestimonial(null);
            props.setShowTestimonialModal(true);
          }}
          isReadOnly={isReadOnly}
        />
      )}
      {activeTab === "bookings" && !isReadOnly && <BookingsTab theme={theme} />}
      {activeTab === "client-work" && !isReadOnly && (
        <ClientWorkTab
          theme={theme}
          onCreateQuote={(inquiry) => {
            setPendingQuoteDraft(draftFromInquiry(inquiry));
            props.onTabChange("quotes");
          }}
        />
      )}
      {activeTab === "quotes" && !isReadOnly && <QuotesTab theme={theme} />}
      {activeTab === "maintenance" && !isReadOnly && <MaintenanceTab theme={theme} />}
      {activeTab === "emails" && !isReadOnly && <EmailsTab theme={theme} />}
      {activeTab === "invoices" && !isReadOnly && (
        <InvoicesTab
          theme={theme}
          onOpenQuote={(id) => {
            setPendingQuoteOpen(id);
            props.onTabChange("quotes");
          }}
        />
      )}
      {activeTab === "payments" && !isReadOnly && (
        <PaymentsTab
          theme={theme}
          onOpenQuote={(id) => {
            setPendingQuoteOpen(id);
            props.onTabChange("quotes");
          }}
        />
      )}
      {activeTab === "analytics" && !isReadOnly && <AnalyticsTab theme={theme} />}
      {activeTab === "traffic" && !isReadOnly && <TrafficTab />}
      {activeTab === "finance" && !isReadOnly && <FinanceTab theme={theme} />}
      {activeTab === "cv" && !isReadOnly && <CvTab theme={theme} />}
      {activeTab === "settings" && !isReadOnly && <SettingsTab theme={theme} />}
      {activeTab === "storage" && !isReadOnly && <StorageCleanupTab theme={theme} />}
    </>
  );
};
