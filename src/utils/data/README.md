# Skill data

The skill icon lookup and category order shared by the site and the admin dashboard.
Skill records themselves come from the database.

```
src/utils/data/
├── skillIconRegistry.jsx  # Icon name -> react-icons component (home SkillsRail, admin Skills tab)
└── skillsTransformer.js   # CATEGORY_ORDER, the admin Skills tab's category order
```

Icons keep their brand colours, so `scripts/check-color-tokens.mjs` exempts the registry.
