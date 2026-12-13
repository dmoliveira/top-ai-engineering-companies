# Top AI and Engineering Companies

[![GitHub Pages Deploy](https://github.com/dmoliveira/top-ai-engineering-companies/actions/workflows/pages.yml/badge.svg)](https://github.com/dmoliveira/top-ai-engineering-companies/actions/workflows/pages.yml)
[![GitHub Pages Ready](https://img.shields.io/badge/GitHub%20Pages-ready-black)](./docs/)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](./LICENSE)
[![Public Repo](https://img.shields.io/badge/repo-public-lightgrey)](./README.md)
[![Support via Stripe](https://img.shields.io/badge/support-stripe-635bff?logo=stripe&logoColor=white)](https://buy.stripe.com/8x200i8bSgVe3Vl3g8bfO00)

Curated GitHub Pages directory of **top AI companies, top engineering companies, and product-first big tech organizations** with **D3 radial tree and treemap views**, key facts, and official engineering or AI study links.

Created by **[Diego Marinho](https://dmoliveira.github.io/my-cv-public/cv/human/)**.

## What this includes

- D3.js radial tree for hierarchy-first exploration
- D3.js treemap for denser category scanning
- multi-word search by company, headquarters, CEO, or skill
- sortable comparison table with shareable filters and selection; phones start here and load D3 only for charts
- Compare switches to labeled cards in narrow panels. **Compare all picks** brings a group together across searches. **Download CSV** includes the filtered companies in sort order, with all sub-types, tags, official URLs and verification dates.
- **Study links** view for engineering blogs, AI research and careers. Track reviewed URLs locally, hide completed links or download the filtered list as a Markdown checklist.
- Tick `[x]` in an exported Markdown list and use **Import checks** to merge reviews across browsers or sources. Unchecked entries leave your progress alone. An unknown checked URL rejects the file with a line number. **Undo import** reverses just the new checks.
- Choose **All resources** to combine sources without repeating shared blogs. **First unread** jumps across pages. The address remembers the study page and filters; reading progress stays in your browser and syncs across tabs.
- **Pick** companies across different searches, use **Only picks** in any view or open **Study all picks** to see the full group’s resources. The address carries the group. In Compare, focus a row and use the arrow keys, Home or End to move through the sorted table.
- Remove individual picks by name even when they are filtered out. In Study links, **Undo** reverses the last review change and finds the restored resource, including on a different page.
- field tags on profiles open the matching study resources
- Profile checklists share review progress with the directory and combine duplicate blog links. **Back to study links** returns to your filtered page and resource; **Study this company** opens just its resources for export.
- filters by country, business type, sub-type, and field tags
- company facts such as founded year, CEO, HQ, and employee scale bucket
- official engineering blog links, AI blog links, career links, and source links
- dedicated static company pages for SEO and deeper study
- static GitHub Pages deployment from `/docs`

## Open the site locally

Serve from `/docs` because the site loads JSON with `fetch()`:

```bash
make serve
```

Open: [http://localhost:8000](http://localhost:8000)

## Validate data, build profiles and check the scripts

```bash
make check
```

## Build static company pages

```bash
make build-pages
```

## Data notes

- this is a curated directory, not a formal financial ranking
- default inclusion bar is companies with 500+ employees and strong engineering or AI relevance
- companies are grouped by `business type → sub-type → company`
- the radial tree emphasizes hierarchy clarity while the treemap emphasizes dense scanning
- treemap tile sizes are equal to avoid inventing an opaque score
- facts should be supported by official public sources whenever possible

## Project structure

- `docs/index.html`: main directory and visualization switcher UI
- `docs/companies/`: generated static company detail pages
- `docs/app.js`: D3 radial tree + treemap logic, filters, and company details
- `docs/styles.css`: visual system and responsive layout
- `docs/data/companies.json`: canonical company dataset
- `docs/data/taxonomy.json`: controlled taxonomy values
- `docs/methodology.html`: curation and inclusion notes
- `docs/support.html`: support and contribution context
- `scripts/build_company_pages.py`: static company-page and sitemap generator
- `scripts/validate_data.py`: dataset validation

## Roadmap ideas

- expand to hundreds of companies while preserving taxonomy quality
- add richer source freshness tracking
- optionally add featured company pages or spotlight articles
- optionally group companies by country

## License

MIT. See `LICENSE`.
