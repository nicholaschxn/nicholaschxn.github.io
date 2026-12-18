---
layout: post
title: Discrete Neural Representation Learning for Piano Audio
description: Designed and built an RVQ-VAE to tokenize piano audio
date: 2026-05-25
---

{% include figure.html src="vae.webp" height="126" alt="Model architecture" caption="Model architecture" %}

Final project for [TTIC 31220](https://www.ttic.edu/courses/#ulda){:target="_blank"} (Spring 2026); link to [paper]({{ '/assets/pdfs/vae-paper.pdf' | relative_url }}){:target="_blank"} and [code](https://github.com/nicholaschxn/piano-vae){:target="_blank"}.

<figure class="audio-demo">
  <div class="audio-pair">
    <div>
      <audio controls preload="metadata" src="{{ '/assets/audio/me original.mp3' | relative_url }}"></audio>
      <p class="audio-label">Original audio</p>
    </div>
    <div>
      <audio controls preload="metadata" src="{{ '/assets/audio/me compressed.mp3' | relative_url }}"></audio>
      <p class="audio-label">RVQ-VAE Reconstructed audio</p>
    </div>
  </div>
  <figcaption>Demo (me playing Liszt's Liebestraum)</figcaption>
</figure>
