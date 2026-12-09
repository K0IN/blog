---
title: "SLH-DSA: signatures from nothing but a hash function"
date: 2026-12-09
description: I wanted to understand SLH-DSA, so I built a small version I could attack. Here it is, to play with.
layout: post
tags:
    - Cryptography
    - Post-Quantum
    - Security
    - Ai assisted writing
aiAssisted: true
---

<script setup>
import ChainDemo from './slh/ChainDemo.vue'
import WotsLab from './slh/WotsLab.vue'
import WotsFig from './slh/WotsFig.vue'
import MerkleLab from './slh/MerkleLab.vue'
import MerkleFig from './slh/MerkleFig.vue'
import ForsLab from './slh/ForsLab.vue'
import ForsFig from './slh/ForsFig.vue'
import ForsTreeFig from './slh/ForsTreeFig.vue'
import SlhLab from './slh/SlhLab.vue'
</script>

Lately there is a lot of movement in the crypto / security world, the [NSA advised anyone to transition to post-quantum cryptography (PQC) algorithms](https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/).\
There is a lot of speculation out there, why this is suddenly happening, [Yes, P-256 is probably cooked](https://www.int08h.com/post/how-cooked-are-your-keys/), [Goldilocks and Elliptic Curve Cryptography](https://www.johndcook.com/blog/2026/12/06/ed448/), [Anthropic's statement](https://www.anthropic.com/news/joint-statement-cryptography).

This prompted a lot of projects to move to PQC and one tool (I really like) stood out: [minisign](https://jedisct1.github.io/minisign/).
There is a [great post from the creator of minisign](https://00f.net/2026/12/04/minisign2/), on why they switched to SLH-DSA (SPHINCS+).

So I was intrigued, how does SLH-DSA work, how do they build a signing algorithm from "just a hash function", and how can this be secure?

> [!WARNING]  
> I'm not a cryptography expert, I might get stuff wrong, this is only to show the concepts as I understand them.

## What we are building

A digital signature works like this: \
I have a **secret key**, and everybody else has my **public key**. With the **secret key** I can make a **signature** for a message and anyone can check with the public key if my **secret key** generated the signature.

SLH-DSA builds all of this out of one **hash function**.

What are the properties of this hash function:

- The same input always gives the same output.
- This is a one-way operation, you can always go from input to output but you can never recover the input from the output (forward is easy, backward is impossible).
- It can handle inputs of any length and returns an output of a fixed size.

Everything below is a toy (very small scale) example. In the real algo, this is of course scaled up.

## 1. Signing one hex digit with a hash chain

First we build a **hash chain**. Pick a random <span class="slh-secret">secret</span> that only you know. Hash it. Then hash the result. Keep going until you've hashed 15 times.

<span class="slh-secret">secret</span> → `hash(secret)` → `hash(hash(secret))` → …

The secret is at position 0. The first hash puts you at position 1. After 15 hashes you're at position 15, so the chain has 16 values in all.

The value at position 15 is your **public key**. You give it to everybody.

**Signing.** Let's sign the message `"banana"`. Hash it with SHA-256 and take the first hex digit<sup><a id="ref-hex" href="#note-hex" role="doc-noteref" aria-label="Footnote 1, hex definition">[1]</a></sup>.

`SHA-256("banana")` → `b493d483…` → first digit `b` → **11**

Reveal the value at position 11. That's your signature for this digit.

**Checking.** The verifier hashes `"banana"` and gets 11 too. Starting with the value you revealed, they hash four more times. If the result matches your public key, the check passes.

Before you shared that signature, everyone else knew only the value at position 15. With a random secret and a secure hash, working back from there to position 11 is computationally infeasible.

<ClientOnly><ChainDemo /></ClientOnly>

::: details Why can't the attacker sign "apple"?
Say you've only signed `"banana"`. The attacker has seen the value at position 11. Now they want to sign `"apple"`.

`SHA-256("apple")` → `3a7bd3e2…` → first digit `3` → **3**

They need the value at position 3. From position 11 they can only hash forward, to 12, 13, 14 and 15. They can't get back to 3.

> [!NOTE]
> If you're like me, you're probably screaming, "Wait, but they *can* go forward!"
>
> Right. Any message that lands on 12, 13, 14 or 15 can be signed by the attacker. And if your message lands on 1, they can sign almost anything. We fix this in step 2.
:::

## 2. Signing one value with WOTS+

**WOTS+**<sup><a id="ref-wots" href="#note-wots" role="doc-noteref" aria-label="Footnote 2, WOTS+ definition">[2]</a></sup> is the one-time signature scheme inside SLH-DSA. In step 1 we built one hash chain. Now let's build several side by side, one per digit. Each chain starts with its own <span class="slh-secret">secret</span> at position 0. Together, those starting values form the **secret key**. Hash the chain ends together, in order, to get your **public key**.

Each column in the pictures below is one chain, with position 0 at the top and 15 at the bottom. Each digit tells you which position to reveal in its column. Given the digits and the revealed values, anyone can finish the chains down to position 15 and hash the ends together. That reconstructs the WOTS+ public key.

Let's sign `pay Bob 10 EUR`. For this toy, take the first four hex digits of its SHA-256 hash. We'll add the WOTS+ checksum in a moment.

`hash("pay Bob 10 EUR")` → `9`, `f`, `e`, `2`

Each digit picks a position in its column. So you reveal positions 9, 15, 14 and 2.

<ClientOnly><WotsFig label="You sign" view="signer" :signed="['pay Bob 10 EUR']" /></ClientOnly>

**Now the attack.** An attacker has your signature and wants to sign a different message with it.

What do they have? Only the four values you revealed. From each one they can hash forward, so everything below it is theirs too. Everything above it stays unknown.

The attacker wants to sign `pay Mallory 1000 EUR`.

`hash("pay Mallory 1000 EUR")` → `2`, `e`, `6`, `f`

- Column 1 needs position 2. You revealed position 9. No way back. **Blocked.**
- Column 2 needs position 14. You revealed position 15. **Blocked.**
- Column 3 needs position 6. You revealed position 14. **Blocked.**
- Column 4 needs position 15. You revealed position 2. Hash forward 13 times. Works.

<ClientOnly><WotsFig label="The attacker tries" :signed="['pay Bob 10 EUR']" target="pay Mallory 1000 EUR" /></ClientOnly>

The signature needs all four, so the forgery fails.

For a different amount, the result can change. In the next picture, `pay Mallory 35 EUR` has the digits `e`, `f`, `e`, `a`. All four positions are reachable from the first signature.

<ClientOnly><WotsFig label="The attacker tries other amounts" :signed="['pay Bob 10 EUR']" target="pay Mallory 35 EUR" /></ClientOnly>

**The fix is a checksum.** You get two more columns. For each digit, count the steps left to position 15. Add them up. For `9`, `f`, `e`, `2` that's `6` + `0` + `1` + `13` = `20`, or `14` in hex. Those two digits are signed in the extra columns, the same way as the others.

If any message digit goes up and none go down, the sum gets smaller. A smaller sum needs an earlier position in at least one checksum column.

Same forgery as before, now with the checksum. Its sum is `07`. You signed `14`. The first checksum column needs position 0, but you revealed position 1.

<ClientOnly><WotsFig label="Same forgery, with checksum" checksum :signed="['pay Bob 10 EUR']" target="pay Mallory 35 EUR" /></ClientOnly>

In SLH-DSA-SHA2-128s, a WOTS+ key signs a 16-byte value. That's 32 hex digits plus 3 checksum digits, so one key has 35 chains.

**Why does a WOTS+ key only sign one message?** So far you signed one message with your key. What if you sign a second one with the same key?

Every signature reveals one value per column. Anyone can hash forward from that value.

You sign a second message with the same key, `pay Carol 25 EUR`. Its digits are `4`, `c`, `7`, `5`. Look at column 1. The first signature revealed position `9`. The second reveals position `4`. Now everything from position `4` down is public.

In each column, the earlier of the two revealed values determines how much of the chain is public. Reusing the key can expose more of it.

Once enough is known, some message fits completely into the known part. Here the fourth try already does.

<ClientOnly><WotsFig label="Two signatures, one key" checksum :signed="['pay Bob 10 EUR', 'pay Carol 25 EUR']" target="pay Mallory 4 EUR" /></ClientOnly>

**That's why a WOTS+ key should sign only one distinct value.**

The interactive demo starts with four message chains. It skips messages with identical four-digit hashes because those represent the same WOTS+ input.

1. Press **Sign**. Then **Brute-force** and **Forge**.
2. Turn on **Checksum chains**. **Brute-force** again. It just keeps counting (you should stop it at some point).
3. Press **Sign again, same key**. **Brute-force** and **Forge** again.

<ClientOnly><WotsLab /></ClientOnly>

## 3. One WOTS+ public key becomes one leaf

A WOTS+ key signs one value. To sign many different values, you need many keys. But nobody wants to keep a list of all your public keys.

A **Merkle tree** lets the verifier check any of those public keys against one root.

Make eight WOTS+ key pairs. Each has its own grid of chains from step 2, with its own secrets. Those are the small grids at the bottom of the picture.

Hash the chain ends in each grid together, just like in step 2. Each box in the bottom row is **one WOTS+ public key**. These boxes are the **leaves**.

Build the tree from the bottom up. Take two neighbours and hash them together. The result is the box above them. The picture shows only the first four hex digits of each value. The demo hashes the full values, along with a public seed<sup><a id="ref-seed" href="#note-seed" role="doc-noteref" aria-label="Footnote 3, public seed definition">[3]</a></sup> and the node's address<sup><a id="ref-addr" href="#note-addr" role="doc-noteref" aria-label="Footnote 4, address definition">[4]</a></sup>.

`hash(a80c, bdda)` → `a3c6`

Do that for every pair. The eight leaves give four values. Then do the same with those four, and again with the two that are left.

`hash(a3c6, 019c)` → `cfcf`\
`hash(cfcf, 59f0)` → `0dab`

One value is left at the top. That's the **root**. It depends on all eight keys. Change any key and the root changes.

<ClientOnly><MerkleFig label="Eight keys, one root" /></ClientOnly>

So there are two kinds of public key now.

- **Each leaf is a WOTS+ public key.** Its matching secret key signs one distinct value. The verifier can recover the leaf from that value and its signature.
- **The root is the tree's public key.** One root covers all eight leaves. You can sign eight different values by using a different WOTS+ secret key for each.

The SLH-DSA public key contains the root of the top tree and the public seed used in the hash computations. We'll reach that top tree in step 5.

**Now you sign.** Pick key 2 and make a WOTS+ signature, like in step 2. From the signed value and the signature, the verifier recovers a public key starting with `d37e`. How do they know it's one of yours?

You send three more values with the signature. The yellow box at each level is the neighbour the verifier needs on the way up.

**The verifier checks.** It hashes its way up, one neighbour at a time.

- `hash(d37e, 0bd5)` → `019c`
- `hash(a3c6, 019c)` → `cfcf`
- `hash(cfcf, 59f0)` → `0dab`

The result starts with `0dab`. The verifier compares the **full root** with the trusted root. They match, so key 2 is one of yours.

Changing the key or a yellow value changes the input to the next hash. For a different key to pass, the whole path would still have to produce the trusted root.

<ClientOnly><MerkleFig label="You sign with key 2, the verifier hashes up" show="verify" /></ClientOnly>

The three yellow values are called the **authentication path**. The WOTS+ signature and that path together are an **XMSS signature**<sup><a id="ref-xmss" href="#note-xmss" role="doc-noteref" aria-label="Footnote 5, XMSS definition">[5]</a></sup>.

::: details What if the attacker brings their own key?
The attacker makes their own WOTS+ key and claims it is your key 2. They send your three yellow values along.

Their public key starts with `9724`. Using the same path gives a root starting with `5eb1`. The verifier expects `0dab…`, so the check fails.

<ClientOnly><MerkleFig label="The attacker brings their own key" show="attack" /></ClientOnly>

To make it fit, they would need a different input that gives the same hash.
:::

You can see the path change in the interactive demo.

1. Click a key in the bottom row. The yellow boxes move with it.
2. Turn on **Use my own key as leaf**. The path turns red and the root no longer matches.

<ClientOnly><MerkleLab /></ClientOnly>

In SLH-DSA, the message hash picks a bottom leaf. Two messages can land on the same one. How can its WOTS+ key stick to signing one value?

## 4. FORS signs the changing message

The trick: the bottom WOTS+ key never signs your message. It always signs the same value, the public key of a **FORS**<sup><a id="ref-fors" href="#note-fors" role="doc-noteref" aria-label="Footnote 6, FORS definition">[6]</a></sup> key. Signing the same value again reveals the same chain values. Nothing new leaks.

The FORS key signs your message instead. Unlike WOTS+, it can sign a few times before it gets weak.

**Building a FORS key.** Make four rows of eight random <span class="slh-secret">secrets</span>. In each row they're numbered 0 to 7. Together, those 32 secrets are the **FORS secret key**.

Hash each secret. The eight hashes of a row are the leaves of a tree, like in step 3. So each row gets its own root. Hash the four roots together. That's the **FORS public key**.

Four trees side by side make a forest. That's where the name comes from.

<ClientOnly><ForsTreeFig label="How the FORS public key is formed" /></ClientOnly>

**Signing.** Let's sign `release v1.0.0`. Hash it and take the first 12 bits<sup><a id="ref-bit" href="#note-bit" role="doc-noteref" aria-label="Footnote 7, bit definition">[7]</a></sup>. Cut them into four chunks of three bits. Each chunk is a number from 0 to 7, one per row.

`hash("release v1.0.0")` → `3`, `2`, `5`, `3`

- Row 1: reveal secret 3.
- Row 2: reveal secret 2.
- Row 3: reveal secret 5.
- Row 4: reveal secret 3.

<ClientOnly><ForsFig label="You sign" :signed="['release v1.0.0']" /></ClientOnly>

You reveal the secrets themselves, not their hashes. With each secret you also send its neighbours in the tree, like the yellow boxes in step 3. The four secrets and their neighbours are the FORS signature.

**Checking.** The verifier hashes each secret to get its leaf. Then it hashes up to the root of that row, one neighbour at a time. It does that for all four rows and hashes the four roots together. The result should be your FORS public key. The WOTS+ key above signed that key. Step 5 checks that part.

**Why only you can sign.** A made-up secret hashes to a different leaf. Its path ends at a different root, so the public key comes out different. And the secrets aren't connected. Revealing one tells you nothing about the others.

::: details What can an attacker do with one signature?
The attacker wants to sign `release v6.6.6-hacked`.

`hash("release v6.6.6-hacked")` → `3`, `4`, `4`, `4`

- Row 1 needs secret 3. You revealed secret 3. They have it.
- Rows 2, 3 and 4 need secrets you never revealed.

<ClientOnly><ForsFig label="The attacker tries" :signed="['release v1.0.0']" target="release v6.6.6-hacked" /></ClientOnly>

One row out of four is not enough. The forgery fails.

To get through, a message has to pick exactly your four revealed secrets. That's a chance of 1/8 × 1/8 × 1/8 × 1/8, or 1 in 4,096.
:::

**Signing again.** Now sign a second message with the same FORS key, `release v1.1.0`. Its picks are `5`, `2`, `7`, `5`. Row 2 picks the same secret as before. The other three rows each reveal a new one.

The attacker can mix secrets from both signatures. After 279 tries they find a message that picks `5`, `2`, `7`, `3`. Three secrets from your second signature, one from your first.

<ClientOnly><ForsFig label="Two signatures, one key" :signed="['release v1.0.0', 'release v1.1.0']" target="release v6.6.6-evil #279" /></ClientOnly>

So FORS doesn't break at once. Every signature makes it a bit weaker. That's why it's called a **few-time signature**. [FIPS 205, section 8](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf#page=39)

**Why is that good enough?** A real SLH-DSA-SHA2-128s FORS key has 14 rows of 4,096 secrets. A signature reveals 14 of those 57,344 secrets, one per row. After two signatures the attacker knows at most two secrets per row. A message has to hit a known secret in all 14 rows. That's a chance of 1 in 2<sup>154</sup> per try.

**Which FORS key gets used?** There isn't just one. Every bottom WOTS+ key has its own FORS key under it. To sign, you hash your message together with your public key and a random value `R`. The result is the message **digest**<sup><a id="ref-digest" href="#note-digest" role="doc-noteref" aria-label="Footnote 8, digest definition">[8]</a></sup>. Part of the digest picks the bottom leaf, and with it the FORS key. The rest picks one secret in each row. `R` goes into the signature, so the verifier gets the same digest.

So you never keep a counter of which keys you used. That's the S in SLH-DSA: **stateless**. Two messages can land on the same FORS key. That's fine, it can take a few signatures.

Here is an interactive demo with a bigger toy: eight rows of 22 secrets. Try this:

1. Press **Sign**. Then **Brute-force**. It just keeps counting. Press **Stop**.
2. Press **× 10** to sign ten more messages with the same key. **Brute-force** again. Now it finds one, usually within a few thousand tries. **Forge** it.

<ClientOnly><ForsLab /></ClientOnly>

This demo shows one FORS key. SLH-DSA-SHA2-128s has 2<sup>63</sup> of them, one under each bottom leaf.

## 5. Putting it all together

Here are the real sizes for SLH-DSA-SHA2-128s. Start at the top. Each tree has 512 WOTS+ leaves. The key counts below are totals for each layer.

- **Layer 6, the top tree** (1 tree, 512 WOTS+ keys). Hash the public keys into one tree, like in step 3. You publish its root together with the public seed.
- **Layer 5** (512 trees, 2<sup>18</sup> WOTS+ keys). Each key in layer 6 signs the root of one of these trees.
- **Layer 4** (2<sup>18</sup> trees, 2<sup>27</sup> WOTS+ keys). Same again, one layer down.
- **Layer 3** (2<sup>27</sup> trees, 2<sup>36</sup> WOTS+ keys).
- **Layer 2** (2<sup>36</sup> trees, 2<sup>45</sup> WOTS+ keys).
- **Layer 1** (2<sup>45</sup> trees, 2<sup>54</sup> WOTS+ keys).
- **Layer 0** (2<sup>54</sup> trees, 2<sup>63</sup> WOTS+ keys).
- **FORS** (2<sup>63</sup> forests). Each bottom WOTS+ secret key signs one FORS public key. Each forest has 14 × 4,096 = 57,344 secrets of 16 bytes each.
- **Your message.** Part of its digest picks the forest. The FORS key there signs the remaining part of the digest.

These seven layers of Merkle trees form the **hypertree**.

To check a signature, start at the bottom. Recover the FORS public key from the message digest and the FORS signature. The bottom WOTS+ key signed that public key. Each WOTS+ key above it signed one subtree root. The verifier follows the Merkle paths until it can compare the top root with the one you published.

The signer keeps the seeds and the top root. For one signature, it can regenerate the nodes it needs in one FORS forest and one tree per layer.

The demo below uses the same structure on a smaller scale. The bottom row of squares shows its 64 FORS keys. Above them sit 16 small trees, then four, then one. Each tree has four WOTS+ leaves.

Start at **your message** and follow the highlighted line. Its hash picks a FORS key. That key signs the message. The square just above it is a WOTS+ public key. Its matching secret key signs the FORS public key.

Inside each tree, the yellow squares show the neighbour hashes. Hash up from the leaf, one neighbour at a time, just like in step 3. At the root, look straight up. The vertical line leads to a WOTS+ public key in the next tree. Its secret key signs the root below it. Follow the same pattern to the top. The final root must match the one in your published key.

<ClientOnly><SlhLab /></ClientOnly>

Hover over a square to see what it represents. In the **Verifier** table, compare the **Merkle root** in row 0 with the **WOTS+ input** in row 1. They're the same bytes.

**What's in one signature?** For SLH-DSA-SHA2-128s, each value below is 16 bytes.

- **Message randomizer.** `R` takes one value.
- **FORS.** Fourteen secrets, each with 12 neighbour hashes, give 182 values.
- **Hypertree.** Each of the seven layers includes 35 WOTS+ chain values and nine neighbour hashes. That's 308 values.

Altogether, that's 491 × 16 = **7,856 bytes**. [FIPS 205, Table 2](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf#page=53)

## 6. TLDR

SLH-DSA is built from hash functions. Hash chains give us WOTS+. Each WOTS+ secret key signs one distinct value.

To sign a message, its randomized hash picks a FORS forest and one secret from each tree in it. The signature reveals those secrets and their Merkle paths. A revealed secret stays public and can be picked again. Spreading signatures across many forests limits how much any one forest reveals.

The bottom WOTS+ key signs the FORS public key. Each higher WOTS+ key signs the root of the tree below it. Those layers of trees are the **hypertree**. **One signature on a root covers every leaf in that tree.** Anyone can follow the signatures and paths back to the root in your published key.

## Definitions

<ol>
    <li id="note-hex" tabindex="-1">
        <strong>Hex</strong> (hexadecimal) writes numbers with 16 digits: <code>0</code> to <code>9</code>, then <code>a</code> to <code>f</code> for 10 to 15. So <code>b</code> is 11 and <code>f</code> is 15. One hex digit holds 4 bits.
        <a href="#ref-hex" role="doc-backlink" aria-label="Back to hex in section 1">↩</a>
    </li>
    <li id="note-wots" tabindex="-1">
        <strong>WOTS+</strong> stands for <em>Winternitz One-Time Signature Plus</em>. It uses hash chains to sign one distinct value per key pair.
        <a href="#ref-wots" role="doc-backlink" aria-label="Back to WOTS+ in section 2">↩</a>
    </li>
    <li id="note-seed" tabindex="-1">
        <strong>Public seed</strong>: a random value that is part of your public key. It goes into every hash, so your hashes differ from everyone else's, even for the same inputs. It doesn't need to be secret.
        <a href="#ref-seed" role="doc-backlink" aria-label="Back to public seed in section 3">↩</a>
    </li>
    <li id="note-addr" tabindex="-1">
        <strong>Address</strong>: every hash is also told where it sits: which layer, which tree, which key, which chain or node. So no two hashes in the whole structure get the same input. FIPS 205 calls it <code>ADRS</code>.
        <a href="#ref-addr" role="doc-backlink" aria-label="Back to address in section 3">↩</a>
    </li>
    <li id="note-xmss" tabindex="-1">
        <strong>XMSS</strong> stands for <em>eXtended Merkle Signature Scheme</em>. In SLH-DSA, an XMSS signature combines a WOTS+ signature with the Merkle path from its public key to the tree root.
        <a href="#ref-xmss" role="doc-backlink" aria-label="Back to XMSS in section 3">↩</a>
    </li>
    <li id="note-fors" tabindex="-1">
        <strong>FORS</strong> stands for <em>Forest of Random Subsets</em>. It signs part of the message digest by revealing one secret and its Merkle path per tree. Reusing the same forest can expose more of its secrets.
        <a href="#ref-fors" role="doc-backlink" aria-label="Back to FORS in section 4">↩</a>
    </li>
    <li id="note-bit" tabindex="-1">
        <strong>Bit</strong>: the smallest piece of data, a 0 or a 1. Three bits count from 0 (<code>000</code>) to 7 (<code>111</code>). One hex digit is four bits.
        <a href="#ref-bit" role="doc-backlink" aria-label="Back to bit in section 4">↩</a>
    </li>
    <li id="note-digest" tabindex="-1">
        <strong>Digest</strong>: the output of a hash function. In SLH-DSA, the message digest is the hash of your message together with <code>R</code> and your public key.
        <a href="#ref-digest" role="doc-backlink" aria-label="Back to digest in section 4">↩</a>
    </li>
</ol>
