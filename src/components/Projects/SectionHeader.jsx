import React from "react";

// pageTitle: on /projects this is the page's h1; on "/" the hero has it.
const SectionHeader = React.memo(
  /** @param {{ pageTitle?: boolean }} props */
  ({ pageTitle = false }) => {
    const Heading = pageTitle ? "h1" : "h2";
    return (
      <div className="text-center mb-16">
        <Heading className="text-5xl md:text-6xl font-bold mb-6">
          <span className="text-gray-700 dark:text-gray-100">Featured </span>
          <span className="text-oceanic-600 dark:text-oceanic-500 font-bold">Projects</span>
        </Heading>
        <p className="text-xl leading-relaxed max-w-3xl mx-auto text-gray-700 dark:text-gray-200">
          A showcase of my technical expertise and creative problem-solving abilities
        </p>
      </div>
    );
  },
);

SectionHeader.displayName = "SectionHeader";

export default SectionHeader;
