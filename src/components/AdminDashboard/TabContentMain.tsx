import React from "react";
import { OverviewToday } from "./tabs/Overview/OverviewToday";
import { MessagesTab } from "./tabs/MessagesTab";
import { CommentsTab } from "./tabs/CommentsTab";
import { SkillsTab } from "./tabs/SkillsTab";
import { ProjectsTab } from "./tabs/ProjectsTab";
import { CertificationsTab } from "./tabs/CertificationsTab";
import type { TabContentProps } from "./TabContentProps";

export const TabContentMain: React.FC<TabContentProps> = (props) => {
  const { activeTab, theme, loading, isReadOnly } = props;
  return (
    <>
      {activeTab === "overview" && (
        <OverviewToday
          isReadOnly={isReadOnly}
          loading={loading}
          waiting={props.waiting}
          projects={props.filteredProjects}
          blogPosts={props.filteredBlogPosts}
          certifications={props.filteredCertifications}
          siteViews={props.siteViews}
          activity={{
            projects: props.filteredProjects,
            messages: props.filteredMessages,
            certifications: props.filteredCertifications,
            skills: props.filteredSkills,
            gallery: props.filteredGallery,
            education: props.filteredEducation,
            journey: props.filteredJourney,
            blogPosts: props.filteredBlogPosts,
            testimonials: props.testimonials,
          }}
        />
      )}
      {activeTab === "messages" && (
        <MessagesTab
          theme={theme}
          loading={loading}
          filteredMessages={props.filteredMessages}
          onStatusChange={props.handleMessageStatusChange}
          deleteMessage={props.handleDeleteMessage}
          isReadOnly={isReadOnly}
        />
      )}
      {activeTab === "comments" && <CommentsTab theme={theme} isReadOnly={isReadOnly} />}
      {activeTab === "skills" && (
        <SkillsTab
          theme={theme}
          loading={loading}
          filteredSkills={props.filteredSkills}
          onDelete={props.requestDeleteSkill}
          onEdit={props.openEditSkill}
          onShowForm={props.openNewSkill}
          isReadOnly={isReadOnly}
        />
      )}
      {activeTab === "projects" && (
        <ProjectsTab
          theme={theme}
          loading={loading}
          filteredProjects={props.filteredProjects}
          onDelete={props.handleDeleteProject}
          onEdit={props.openEditProject}
          onShowForm={props.openNewProject}
          isReadOnly={isReadOnly}
        />
      )}
      {activeTab === "certifications" && (
        <CertificationsTab
          theme={theme}
          loading={loading}
          filteredCertifications={props.filteredCertifications}
          onDelete={props.handleDeleteCertification}
          onEdit={props.openEditCertification}
          onShowForm={props.openNewCertification}
          isReadOnly={isReadOnly}
        />
      )}
    </>
  );
};
