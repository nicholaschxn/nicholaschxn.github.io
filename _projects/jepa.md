---
layout: post
title: Group Representations in JEPA
description: JEPA models can learn representation theory (in progress)
date: 2026-12-26
---

*[paper in progress]*

### Overview

Joint-embedding predictive architectures (JEPAs) learn by predicting in the latent space rather than the observation space, but the structure of the latent space and what the predictor learns are often unclear. 

Group theory gives an interesting setting to study what JEPA learns: I trained an action-conditioned JEPA on a group (specifically the [symmetric group](https://en.wikipedia.org/wiki/Symmetric_group){:target="_blank"} $S_4$) so that an encoder maps each state $g\in S_4$ to a latent $z_g\in \mathbb{R}^d$, then the predictor $f$ takes a latent $z_g$ and action $a\in S_4$ and outputs $f(z_g, a)\in \mathbb{R}^d$, where the predictor is trained so that $f(z_g, a)$ approximates $z_{ga}$ (the latent of $ga$).

{% include figure.html src="jepa_diagram.svg" width="480" height="368" alt="JEPA with group actions: g and ga are encoded, the predictor takes z_g and action a, and its output is compared with z_ga" 
caption="
Action-conditioned JEPA on $S_4$ trained to minimize prediction error
" %}

A JEPA model trained on this is interesting because [representation theory](https://en.wikipedia.org/wiki/Representation_theory){:target="_blank"} gives a natural notion of what the latent space and predictor should be. For some background, representation theory is a branch of math that gives a way to describe groups in terms of linear transformations. 

Specifically, for any group $G$, a representation of $G$ is a homomorphism $\phi:G\to GL(V)$ that maps each element $g\in G$ to an invertible linear transformation $T\in GL(V)$.

Representation theory gives a useful perspective to look at this problem because if we set our vector space to $V=\mathbb{R}^d$, then every element $g\in S_4$ has a real valued matrix representation.

Going back to our JEPA problem, using representation theory, there's a natural idea of what the latent space and predictor can be.

Consider any representation $\rho: S_4\to GL(\mathbb{R}^d)$. Letting the latent of the identity $e$ be the vector $z_e$, then for any $g\in S_4$, let the latent $z_g$ be where $\rho(g)$ sends the identity latent, or

$$z_g = z_e\rho(g),$$

which uniquely determines every latent vector. Since every representation of $S_4$ uniquely decomposes (up to isomorphism) into the direct sum of irreducible representations (irreps), our representation $\rho$ is block diagonal (after a change of basis) so

$$\rho(g) \cong \rho_1(g) \oplus \cdots \oplus \rho_k(g).$$

Using this fact, the latent space $\mathbb{R}^d$ splits into a direct sum so that

$$\mathbb{R}^d = V_1 \oplus \dots \oplus V_k,$$

where each component $V_i$ is only transformed by its corresponding irrep.

For the predictor, since $\rho$ is a homomorphism, 

$$z_g\,\rho(a) = z_e\,\rho(g)\rho(a) = z_e\,\rho(ga) = z_{ga},$$

so the predictor we get is $f(z_g, a) = z_g\rho(a),$ which multiplies each latent by the matrix for each action given by the representation.

This gives two questions: (1) does JEPA learn this latent space and predictor that representation theory gives, and (2) if so, what representations does it learn and why? 

### Methodology

For the main experiments, I trained two action-conditioned JEPAs on $S_4$: one trained by letting each element be a random 50-dimensional vector and another trained by having several images of cubes representing the orientation for each element (since $S_4$ is isomorphic to the rotational symmetries of a cube), with each image having slight variations like camera angle, size, lighting, etc. (similar to MNIST but for the rotational symmetries of a cube).

{% include figure.html src="cube_examples.svg" width="640" height="380" keep_colors=true alt="Grid of cube images: four rows, one per element of S4, with six varied images of the same cube orientation in each row" caption="
Sample training images; each row is an element of $S_4$ shown as a cube orientation
" %}

I used an MLP encoder for the model trained on vectors and a CNN encoder for the model trained on images, both with a 16-dimensional latent space $(d=16)$ and an MLP predictor. The loss is the prediction error with [VICReg](https://arxiv.org/abs/2105.04906){:target="_blank"} to prevent the latents from collapsing to a single point.

For both models, I trained on 20 random seeds with a quarter of the $24\times24$ state-action pairs reserved for evaluation, with evaluation set accuracy measured by having the model predict the result on these held out pairs. As a control, I also trained on shuffled cube images, where the images were the same but the element of $S_4$ for each orientation was randomly assigned.

### Results

The trained models can end up learning representations predicted by representation theory. To test this, for each action $a\in S_4$, I fit a matrix so that for every $g\in S_4$, 

$$z_g M_a \approx z_{ga} \text{ and } f(z_g, a) \approx z_g M_a,$$

which is the same form mentioned before where 

$$z_g \rho(a) = z_{ga} \text{ and } f(z_g, a) = z_g \rho(a).$$

When trained on vectors, 18/20 seeds were able to achieve over 95% accuracy on the evaluation set and in 12/20, fitting these matrices explained over 99% of the variance for both the latents and the predictor.

Training on images was slightly different; 18/20 seeds achieved over 95% accuracy on the evaluation set but none had matrices explaining over 99% of the variance. However, of the 16 latent dimensions, depending on the seed, between 5 and 14 of them would fit a representation almost exactly. In 16/20 seeds, the model achieved over 95% accuracy and removing these dimensions that didn't fit a representation did not affect the accuracy on the evaluation set.

Interestingly, the models learned different irreps depending on the input structure. To determine how much of each irrep a model learned, I split its latents using the characters of $S_4$. First, I subtracted the mean latent which removes the $\text{trivial}$ irrep to get centered latents. Then for each irrep $\rho$ with dimension $d_\rho$ and character $\chi_\rho(a) = \text{tr}\,\rho(a)$, the $\rho$ component of each latent is

$$z_g^{(\rho)} = \frac{d_\rho}{24}\sum_{a\in S_4} \chi_\rho(a)\, z_{ga},$$

or the standard projection from character theory. This keeps the part of each latent that is transformed by $\rho$ and removes the others, so summing the component from each irrep we get the centered latent $z_g = \sum_\rho z_g^{(\rho)}$. To calculate the share of the variance that each irrep has, we sum over the share of the variance of each irrep for every latent, or 

$$\text{Variance explained by }\rho = \frac{\sum_g \|z_g^{(\rho)}\|^2}{\sum_g \|z_g\|^2}.$$

Since this can be calculated for any latents, the shares can explain how much of each irrep is present but not how well the latents fit each irrep. To determine how much of each irrep fits a representation for each irrep, I used the same matrices $M_a$ as before but measured the fit for each direction in the latent space instead of the whole space.

$S_4$ has five irreps, which can be described using a cube:

| Irrep | Dimension | What it describes | Faithful |
|---|---|---|---|
| $\text{trivial}$ | 1 | Nothing (always 1) | No |
| $\text{sign}$ | 1 | Is the permutation even or odd | No |
| $E$ | 2 | How the cube's 3 axes are permuted | No |
| $T$ | 3 | How the cube's 4 diagonals are permuted | Yes |
| $T'$ ($\text{sign}\otimes T$) | 3 | The rotation of the cube | Yes |
{: .lined}


A representation is faithful if it has a distinct matrix for each element. Decomposing the latent space as the direct sum of irreps, to keep all latent states distinguishable, there needs to be at least one copy of $T$ or $T'$ because $\text{trivial}$, $\text{sign}$, and $E$ can't distinguish between all states even when combined.

| Trained on | More $T$ | More $T'$ |
|---|---|---|
| Vectors | 11/20 | 9/20 |
| Cube images | 0/20 | 20/20 |
| Shuffled cube images | 15/20 | 5/20 |

With a vector representing each state, the model is split between learning $T$ and $T'$ but trained on images it consistently learns $T'$ over $T$. 

Since an image of a cube is determined by the direction each of the six faces points, which the rotations permute, by computing the characters it follows that this decomposes into $\text{trivial}\oplus E\oplus T'.$ In comparison, for the regular representation of $S_4$, we have the usual decomposition into $\text{trivial}\oplus\text{sign} \oplus 2E \oplus 3T \oplus 3T'.$ 

The images already contained $T'$ over $T$ as even the untrained CNNs preferred $T'$ over $T$ in 20/20 seeds, so to test whether this was what was causing the model to learn $T'$ instead of $T$, I also tested what irreps the models trained on shuffled cubes learned. These models were able to achieve similar accuracy (19/20 had over 95% accuracy on the evaluation set) but only 5/20 contained $T'$ over $T$, suggesting that how the input lines up with the group affects which representation is learned.

<div>
<iframe src="{{ '/assets/site_figures.html' | relative_url }}?fig=vectors&bare"
  title="What a vector-trained model learns about cube rotations"
  width="100%" height="560" style="display:block; border:0; margin:2em 0"></iframe>
</div>

When trained on vectors, for this seed, the latent space decomposes into $\text{sign}\oplus 3T'$ and 100% of the variance in the latent space is explained by this decomposition. Before training, the latent space is split between $T$ and $T'$ as predicted by the regular representation of $S_4$, but in this case the model converged towards only representing $T'$. Checking the matrix fit for each direction in the latent space and then seeing which irrep each direction belongs to, we can calculate how well each irrep fits the latents. We call an irrep organized if the matrices explain over 99% of the variance in all of its directions.

<div>
<iframe src="{{ '/assets/site_figures.html' | relative_url }}?fig=images&bare"
  title="What an image-trained model learns about cube rotations"
  width="100%" height="560" style="display:block; border:0; margin:2em 0"></iframe>
</div>

When trained on images, the latent space for this seed ended with 88% of the variance in the irreps $T'$, $E$, and $\text{sign}$. The remaining 12% lies in the $T$ part, but this isn't a complete copy of $T$ and removing these dimensions did not affect the evaluation set accuracy, suggesting that the model only needs the part of the latent space with the representation $\text{sign}\oplus 2E\oplus 3T'$. Although the untrained model already contained $T'$ over $T$, the training process added structure to the latent space as no untrained model had a complete copy of $T'$ that fit a representation but 16/20 trained models could use only the part of the latent space that fit a representation and achieve over 95% accuracy.

### Discussion

We saw that JEPA can, but not always, learn a representation of $S_4$ in the latent space without being forced to, and that the representation learned depends on the structure of the input. However, this was only one example and future work could be done on the same question but with larger groups and more modalities.

### Sources
- Assran, M., Duval, Q., Misra, I., Bojanowski, P., Vincent, P., Rabbat, M., LeCun, Y., & Ballas, N. (2023). [Self-Supervised Learning from Images with a Joint-Embedding Predictive Architecture](https://arxiv.org/abs/2301.08243){:target="_blank"}. CVPR.
- Bardes, A., Ponce, J., & LeCun, Y. (2022). [VICReg: Variance-Invariance-Covariance Regularization for Self-Supervised Learning](https://arxiv.org/abs/2105.04906){:target="_blank"}. ICLR.
- Chughtai, B., Chan, L., & Nanda, N. (2023). [A Toy Model of Universality: Reverse Engineering How Networks Learn Group Operations](https://arxiv.org/abs/2302.03025){:target="_blank"}. ICML.
- Fulton, W., & Harris, J. (1991). *Representation Theory: A First Course*. Springer.
- Jha, D., Xie, Y., Yu, B., & Mehra, V. (2026). [BRo-JEPA: Learning Modular Transformations in Latent Space](https://arxiv.org/abs/2606.01372){:target="_blank"}. arXiv preprint.
- LeCun, Y. (2022). [A Path Towards Autonomous Machine Intelligence](https://openreview.net/forum?id=BZ5a1r-kVsf){:target="_blank"}. OpenReview.
- Marchetti, G. L., Kunin, D., Myers, A., Acosta, F., & Miolane, N. (2026). [Sequential Group Composition: A Window into the Mechanics of Deep Learning](https://arxiv.org/abs/2602.03655){:target="_blank"}. ICML.
- Nanda, N., Chan, L., Lieberum, T., Smith, J., & Steinhardt, J. (2023). [Progress Measures for Grokking via Mechanistic Interpretability](https://arxiv.org/abs/2301.05217){:target="_blank"}. ICLR.
