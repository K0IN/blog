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

First we build a **hash chain**, a primitive we later use for signing. To create a hash chain pick a random <span class="slh-secret">secret</span> that only you know. Hash it. Then hash the result. Keep going until you've hashed 15 times (in this case 16 is the length of the chain, including the starting secret).

The value at position 15 is the **public key** of the chain.

Let's sign the message `"banana"` with this chain.
Hash it and take the first hex digit<sup><a id="ref-hex" href="#note-hex" role="doc-noteref" aria-label="Footnote 1, hex definition">[1]</a></sup> (in real you would have multiple chains, one for each digest in the hash, we will get to this later).

Reveal the value at position 11. That's your signature for this digit.

To check this, the verifier hashes `"banana"` and gets 11 too. Starting with the value you revealed, they hash four more times. If the result matches your public key, the check passes.

Try it below. The signer signs `banana`. The attacker's box copies it until you type into it.

1. Type `apple` for the attacker. It needs position 3. That's above your signature, so it fails.
2. Try `lemon`. It needs position 15. That's below, so it works.
3. Change the signer's message and see what changes.

<ClientOnly><ChainDemo /></ClientOnly>

## 2. Signing one value with WOTS+

**WOTS+**<sup><a id="ref-wots" href="#note-wots" role="doc-noteref" aria-label="Footnote 2, WOTS+ definition">[2]</a></sup> is a **one-time signature scheme** used inside SLH-DSA. In step 1 we built one hash chain. Now let's build several side by side, one per digit (of a sha256 hash). Each chain starts with its own <span class="slh-secret">secret</span> at position 0. Together, those starting values form the **secret key**. Hash the chain ends together, in order, to get your **public key**.

Each column in the pictures below is one chain, with position 0 at the top and 15 at the bottom. Each digit tells you which position to reveal in its column. Given the digits and the revealed values, anyone can finish the chains down to position 15 and hash the ends together. That reconstructs the WOTS+ public key.

Let's sign `pay Bob 10 EUR`. For this toy, we take the first four hex digits of its SHA-256 hash.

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

To fix this, WOTS+ uses extra checksum columns. For each digit, count the steps left to position 15. Add them up. For `9`, `f`, `e`, `2` that's `6` + `0` + `1` + `13` = `20`, or `14` in hex. Those two digits are signed in the extra columns, the same way as the others.

If any message digit goes up and none go down, the sum gets smaller. A smaller sum needs an earlier position in at least one checksum column.

Same forgery as before, now with the checksum. Its sum is `07`. You signed `14`. The first checksum column needs position 0, but you revealed position 1.

<ClientOnly><WotsFig label="Same forgery, with checksum" checksum :signed="['pay Bob 10 EUR']" target="pay Mallory 35 EUR" /></ClientOnly>

So checksums, balance the revealed values to be (if all others are very deep (close to 0) very shallow (revealing close to 15) and the other way around) harder to forge.\
In SLH-DSA-SHA2-128s, a WOTS+ key signs a 16-byte value. That's 32 hex digits plus 3 checksum digits, so one key has 35 chains.

**Why does a WOTS+ key only sign one message?** So far you signed one message with your key. What if you sign a second one with the same key?

Every signature reveals one value per column. Anyone can hash forward from that value.

You sign a second message with the same key, `pay Carol 25 EUR`. Its digits are `4`, `c`, `7`, `5`. Look at column 1. The first signature revealed position `9`. The second reveals position `4`. Now everything from position `4` down is public.

In each column, the earlier of the two revealed values determines how much of the chain is public. Reusing the key can expose more of it.

Once enough is known, some message fits completely into the known part. Here the fourth try already does.

<ClientOnly><WotsFig label="Two signatures, one key" checksum :signed="['pay Bob 10 EUR', 'pay Carol 25 EUR']" target="pay Mallory 4 EUR" /></ClientOnly>

**That's why a WOTS+ key signs only one distinct message.**

The interactive demo starts with four message chains. It skips messages with identical four-digit hashes because those represent the same WOTS+ input.

1. Press **Sign**. Then **Brute-force** and **Forge**.
2. Turn on **Checksum chains**. **Brute-force** again. It just keeps counting (you should stop it at some point).
3. Press **Sign again, same key**. **Brute-force** and **Forge** again.

<ClientOnly><WotsLab /></ClientOnly>

## 3. One WOTS+ public key becomes one leaf

A WOTS+ key signs one value. To sign more, you need more keys. But nobody wants to keep a list of all your public keys.

The fix is a **Merkle tree**. It turns many public keys into one.

**Building the tree.** Make eight WOTS+ keys. Each one is a full grid of chains from step 2, with its own secrets. They are the small grids at the bottom of the picture.

Hash the chain ends of each grid together, like in step 2. That gives eight WOTS+ public keys. Each box in the bottom row is **one WOTS+ public key**. These boxes are the **leaves**.

Now go up. Take two neighbours and hash them together. The result is the box above them.

`hash(a80c, bdda)` → `a3c6`

Do that for every pair. Eight leaves give four values. Do it again with those four, and again with the two that are left.

`hash(a3c6, 019c)` → `cfcf`\
`hash(cfcf, 59f0)` → `0dab`

One value is left at the top. That's the **root**. It depends on all eight keys. Change any key and the root changes.

<ClientOnly><MerkleFig label="Eight keys, one root" /></ClientOnly>

The picture only shows the first four hex digits of each value. The real hashes use the full values, plus a public seed<sup><a id="ref-seed" href="#note-seed" role="doc-noteref" aria-label="Footnote 3, public seed definition">[3]</a></sup> and the node's address<sup><a id="ref-addr" href="#note-addr" role="doc-noteref" aria-label="Footnote 4, address definition">[4]</a></sup>.

So there are two kinds of public key now.

- **Each leaf is a WOTS+ public key.** It belongs to one WOTS+ key, and that key signs once. Nobody needs to know it in advance.
- **The root is the tree's public key.** That's the one you hand out. It stands for all eight WOTS+ keys. So you can sign eight values with it, one per key.

Your SLH-DSA public key is such a root. It's the root of the top tree, plus the public seed. We get to the top tree in step 5.

**Signing.** Pick key 2 and make a WOTS+ signature, like in step 2. The verifier finishes the chains and gets the public key `d37e`. But it has never seen `d37e`. It only knows the root.

So you send three more values along. They are the yellow boxes in the picture below: the neighbour at each level on the way up.

**Checking.** The verifier hashes its way up, one neighbour at a time.

- `hash(d37e, 0bd5)` → `019c`
- `hash(a3c6, 019c)` → `cfcf`
- `hash(cfcf, 59f0)` → `0dab`

It ends at `0dab`. That's the root it trusts. So key 2 is one of yours.

<ClientOnly><MerkleFig label="You sign with key 2, the verifier hashes up" show="verify" /></ClientOnly>

The three yellow values are called the **authentication path**. A WOTS+ signature plus its path is an **XMSS signature**<sup><a id="ref-xmss" href="#note-xmss" role="doc-noteref" aria-label="Footnote 5, XMSS definition">[5]</a></sup>.

**Why only you can sign.** Swap the key or change a yellow value, and every hash above it comes out different. It never ends at `0dab`.

::: details What if the attacker brings their own key?
The attacker makes their own WOTS+ key and claims it's your key 2. They send your three yellow values along.

Their public key is `9724`, not `d37e`. Hashing up the same path ends at `5eb1`, not at `0dab`. Rejected.

<ClientOnly><MerkleFig label="The attacker brings their own key" show="attack" /></ClientOnly>

To make it fit, they would need a different input that gives the same hash.
:::

Here is an interactive demo. Try this:

1. Click a key in the bottom row. The yellow boxes move with it.
2. Turn on **Use my own key as leaf**. The path turns red and the root no longer matches.

<ClientOnly><MerkleLab /></ClientOnly>

One problem is left. In SLH-DSA, the message hash picks which bottom leaf signs. So two messages can land on the same WOTS+ key. But that key signs only one value. Step 4 fixes that.

## 4. FORS signs the changing message

The fix is **FORS**<sup><a id="ref-fors" href="#note-fors" role="doc-noteref" aria-label="Footnote 6, FORS definition">[6]</a></sup>. It's a second signature scheme inside SLH-DSA, to signs a message.

A FORS key is a grid of secrets. The message hash picks one secret in each row, and you reveal those. Unlike a WOTS+ key, a FORS key can sign a few times before it gets weak(er).

Lets build a FORS key, for our toy example, first make four rows of eight random <span class="slh-secret">secrets</span>, numbered 0 to 7 in each row. Those 32 secrets are the **FORS secret key**.

Hash each secret. The eight hashes of a row are the leaves of a tree. Hash the four roots together. That's the **FORS public key**. Four trees make a forest. That's the forest in FORS.

<ClientOnly><ForsTreeFig label="How the FORS public key is formed" /></ClientOnly>

Let's sign `release v1.0.0`. Hash it and cut the first 12 bits<sup><a id="ref-bit" href="#note-bit" role="doc-noteref" aria-label="Footnote 7, bit definition">[7]</a></sup> into four chunks of three. Each chunk is a number from 0 to 7, one per row.

`hash("release v1.0.0")` → `3`, `2`, `5`, `3`

So you reveal secret 3 in row 1, secret 2 in row 2, secret 5 in row 3 and secret 3 in row 4.

<ClientOnly><ForsFig label="You sign" :signed="['release v1.0.0']" /></ClientOnly>

You reveal the secrets themselves, not their hashes. With each one you send its neighbours in the tree, like the yellow boxes in step 3. Together that's the FORS signature.

**Checking.** The verifier hashes each secret and hashes up to the root of its row. Then it hashes the four roots together. That must give your FORS public key, the value your WOTS+ key signed.

**Why only you can sign.** A made-up secret gives a different leaf, a different root and a different public key. And the secrets aren't connected. Knowing one tells you nothing about the others.

::: details What can an attacker do with one signature?
The attacker wants to sign `release v6.6.6-hacked`.

`hash("release v6.6.6-hacked")` → `3`, `4`, `4`, `4`

Row 1 needs secret 3. You revealed it. Rows 2, 3 and 4 need secrets you never revealed.

<ClientOnly><ForsFig label="The attacker tries" :signed="['release v1.0.0']" target="release v6.6.6-hacked" /></ClientOnly>

One row out of four is not enough. A message has to pick exactly your four secrets. That's 1/8 × 1/8 × 1/8 × 1/8, a chance of 1 in 4,096.
:::

Signing a second message with the same key, `release v1.1.0`. It picks `5`, `2`, `7`, `5`. Row 2 picks the same secret again. The other three rows each reveal a new one.

Now the attacker can use secrets he learned form your first signing and second signing. After 279 tries they find a message that picks `5`, `2`, `7`, `3`. Three secrets from your second signature, one from your first.

<ClientOnly><ForsFig label="Two signatures, one key" :signed="['release v1.0.0', 'release v1.1.0']" target="release v6.6.6-evil #279" /></ClientOnly>

So FORS doesn't break at once. Every signature makes it a bit weaker, by revealing a secret to the verifier. That's why it's called a **few-time signature**.

**Why is that good enough?** A real SLH-DSA-SHA2-128s FORS key has 14 rows of 4,096 secrets. After two signatures the attacker knows at most two per row. A forgery needs a known secret in all 14 rows. That's a chance of 1 in 2<sup>154</sup> per try.

**Which FORS key gets used?** There isn't just one. Every bottom WOTS+ key has its own. To sign, you hash your message with your public key. That's the message **digest**<sup><a id="ref-digest" href="#note-digest" role="doc-noteref" aria-label="Footnote 8, digest definition">[8]</a></sup>. One part of it picks the FORS key. The rest picks the secrets.

So nobody keeps a counter of used keys. That's the "stateless" in SLH-DSA. Two messages can land on the same FORS key. That's fine, it can take a few.

Here is an interactive demo with a bigger toy, eight rows of 22 secrets. Try this:

1. Press **Sign**, then **Brute-force**. It just keeps counting. Press **Stop**.
2. Press **× 10** to sign ten more messages with the same key. **Brute-force** again. Now it finds one, usually within a few thousand tries. **Forge** it.

<ClientOnly><ForsLab /></ClientOnly>

This demo is one FORS key. SLH-DSA-SHA2-128s has 2<sup>63</sup> of them.

## 5. Putting it all together

Now stack it all up. The demo below is a toy with small numbers.

**The structure.** From top to bottom:

- **Layer 2, the top tree** (1 tree, 4 WOTS+ keys). One Merkle tree, like in step 3. Its root is your **public key**.
- **Layer 1** (4 trees, 16 WOTS+ keys). Each WOTS+ key in the top tree signs the root of one of these trees.
- **Layer 0** (16 trees, 64 WOTS+ keys). Same again, one layer down.
- **FORS** (64 FORS keys). One under each bottom WOTS+ key, which signs its public key. Each FORS key has 4 rows of 8 secrets, like in step 4.
- **Your message.** Its digest picks one FORS key. That key signs the message.

The three layers of trees together are called the **hypertree**.

**One signature.** It's a chain of signatures, from your message up to the top. The bar at the top of the demo shows its parts in this order:

1. **R.** The random value from step 4. The verifier needs it to get the same digest.
2. **FORS.** The FORS key signs your message.
3. **XMSS layer 0.** A WOTS+ key in layer 0 signs that FORS public key.
4. **XMSS layer 1.** A WOTS+ key in layer 1 signs the root of that layer 0 tree.
5. **XMSS layer 2.** A WOTS+ key in layer 2 signs the root of that layer 1 tree.

Each XMSS part is a WOTS+ signature plus the neighbours on the way up, like in step 3.

**Checking.** The verifier walks the same way up. The message and the FORS signature give the FORS public key. That and the first WOTS+ signature give a WOTS+ public key, a leaf. Hashing up gives the root of that tree. The next WOTS+ key signed that root. And so on. The last root must be the one you published.

Change anything on the way and the last root comes out different.

<ClientOnly><SlhLab /></ClientOnly>

**What's in one signature?** Each value is 16 bytes. These are the sizes in the bar:

- **R**: 1 value. 16 bytes.
- **FORS**: 4 secrets, each with 3 neighbours. 16 values, 256 bytes.
- **Each XMSS layer**: a WOTS+ signature (35 chain values) and 2 neighbours. 37 values, 592 bytes.

That's 16 + 256 + 3 × 592 = **2,048 bytes**.

::: details The real sizes
SLH-DSA-SHA2-128s is built the same way, just bigger.

| | Toy | SLH-DSA-SHA2-128s |
| --- | --- | --- |
| Layers of trees | 3 | 7 |
| WOTS+ keys per tree | 4 | 512 |
| FORS keys | 64 | 2<sup>63</sup> |
| One FORS key | 4 rows of 8 secrets | 14 rows of 4,096 secrets |
| Signature | 2,048 bytes | 7,856 bytes |

Layer by layer:

- **Layer 6, the top tree** (1 tree, 512 WOTS+ keys).
- **Layer 5** (512 trees, 2<sup>18</sup> WOTS+ keys).
- **Layer 4** (2<sup>18</sup> trees, 2<sup>27</sup> WOTS+ keys).
- **Layer 3** (2<sup>27</sup> trees, 2<sup>36</sup> WOTS+ keys).
- **Layer 2** (2<sup>36</sup> trees, 2<sup>45</sup> WOTS+ keys).
- **Layer 1** (2<sup>45</sup> trees, 2<sup>54</sup> WOTS+ keys).
- **Layer 0** (2<sup>54</sup> trees, 2<sup>63</sup> WOTS+ keys).
- **FORS** (2<sup>63</sup> FORS keys). Each has 14 × 4,096 = 57,344 secrets of 16 bytes.

One signature:

- FORS: 14 secrets, each with 12 neighbours. 182 values.
- Hypertree: 7 layers, each with a WOTS+ signature (35 chain values) and 9 neighbours. 308 values.

That's 491 × 16 = **7,856 bytes**. [FIPS 205, Table 2](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf#page=53)

Nobody ever builds all of this. Every secret is computed from one seed when it's needed. To sign, you build one FORS key and one tree per layer, so 7 trees of 512 keys. That's also why it's stacked in layers. One single tree with 2<sup>63</sup> leaves could never be built.
:::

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
