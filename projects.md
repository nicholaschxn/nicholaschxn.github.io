---
title: Projects
permalink: /projects/
---

<!-- Projects are listed automatically, newest first, from the files in _projects/. -->
<ul class="project-list" data-ascii-light>
{% assign sorted = site.projects | sort: 'date' | reverse %}
{% for p in sorted %}
  <li>
    <a href="{{ p.url | relative_url }}">{{ p.title }}</a>
    <p>{{ p.description }}</p>
  </li>
{% endfor %}
</ul>
