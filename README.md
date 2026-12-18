# nicholaschxn.github.io

Personal site with an animated ASCII field background. GitHub Pages builds it with Jekyll — just edit Markdown and push.

## Editing

| What | Where |
| --- | --- |
| Home page text | `index.md` |
| Add a project | new file in `_projects/` (copy an existing one); it shows on /projects/ automatically, sorted by `date` |
| Name, GitHub/LinkedIn links, nav menu | `_config.yml` |
| Add a page | new `something.md` with `title:` and `permalink: /something/` in the front matter, then add it to `nav` in `_config.yml` |
| Images / PDFs / audio | `assets/images`, `assets/pdfs`, `assets/audio` — link as `{{ '/assets/images/x.png' \| relative_url }}` |
| Colors, fonts, spacing | `assets/css/style.css` |
| Animation settings | `settings` at the top of `assets/js/field-background.js` |

Project front matter:

```yaml
---
title: Transformer Belief Updates
description: One line shown on the Projects page
date: 2026-12-10
---
```

Add an image with a caption:

```liquid
{% include figure.html src="koch.png" alt="What the image shows" caption="Text under the image" %}
```

`src` is a file in `assets/images/`; `width` (px, default 300) and `height` (px at that width, stops the page jumping while it loads) are optional. Big photos load faster as WebP: `cwebp -q 85 -resize 1280 0 photo.png -o photo.webp`. Write links in Markdown: `[paper]({{ '/assets/pdfs/x.pdf' | relative_url }})`; add `{:target="_blank"}` right after a link to open it in a new tab.

Math works with `$...$` (MathJax).

## Preview locally (optional)

```
bundle install
bundle exec jekyll serve
```
