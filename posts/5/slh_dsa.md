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
- This is a one-way operation, you can always go from input to output but you can't get back from the output to the input (forward is easy, backward is practically impossible: all you could do is guess inputs, and that takes far too long).
- It can handle inputs of any length and returns an output of a fixed size.

Everything below is a toy (very small scale) example. In the real algo, this is of course scaled up.

## 1. Building a hash chain

First we build a **hash chain**, a primitive we later use for signing. \
To create a hash chain pick a random <span class="slh-secret">secret</span> that only you know. \
Hash it. Then hash the result. \
Keep going until you've hashed 15 times (in this case 16 is the length of the chain, including the starting secret).

The value at position 15 is the **public key** of the chain.

One chain can sign one hex digit<sup><a id="ref-hex" href="#note-hex" role="doc-noteref" aria-label="Footnote 1, hex definition">[1]</a></sup>, a number from 0 to 15. A message hash has many digits. So for now we only sign the first one. Step 2 adds a chain for every other digit.

Take the message `"banana"`. Its hash starts with `b`, which is 11. So you reveal the value at position 11. That's your signature for this digit.

To check this, the verifier hashes `"banana"` and gets 11 too. Starting with the value you revealed, they hash four more times. If the result matches your public key, the check passes.

Try it below. The signer signs `banana`. The attacker's box copies it until you type into it.

1. Type `apple` for the attacker. It needs position 3. That's above your signature, so it fails.
2. Try `lemon`. It needs position 15. That's below, so it works.
3. Change the signer's message and see what changes.

<ClientOnly><ChainDemo /></ClientOnly>

## 2. Signing one value with WOTS+

**WOTS+**<sup><a id="ref-wots" href="#note-wots" role="doc-noteref" aria-label="Footnote 2, WOTS+ definition">[2]</a></sup> is a **one-time signature scheme** used inside SLH-DSA. In step 1 we built one hash chain. Now let's build several side by side, one per hex digit of the value we want to sign. Each chain starts with its own <span class="slh-secret">secret</span> at position 0. Together, those starting values form the **secret key**. Hash the chain ends together, in order, to get your **public key**.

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

## 3. One signature for a whole tree

A **WOTS+** key **signs one value**. That doesn't sound like much. But we can build something that lets this one signature cover many values at once. It's called a **Merkle tree**.

To Build such a tree, we start with eight values (for now assume just random data, in the next chapter we will go into detail what this actually is). 
These are the **leaves**. Take two neighbours and hash them together. The result is the box above them. Repeat until one value is left. That's the **root**.

<ClientOnly><MerkleFig plain formulas label="Eight leaves, one root" /></ClientOnly>

The picture only shows the first four hex digits of each value. The real hashes also mix in a public seed<sup><a id="ref-seed" href="#note-seed" role="doc-noteref" aria-label="Footnote 3, public seed definition">[3]</a></sup> and the node's address<sup><a id="ref-addr" href="#note-addr" role="doc-noteref" aria-label="Footnote 4, address definition">[4]</a></sup>.

The root is one value. So your WOTS+ key can sign it, like in step 2. And the root depends on every leaf. So that one signature covers all eight values.

**Checking a leaf.** To show that leaf 2 is part of the signed tree, you send three values with it: the neighbour at each level on the way up. They are the yellow boxes. The verifier hashes its way up. If it ends at the signed root, the leaf is part of the tree.

<ClientOnly><MerkleFig plain label="Proving leaf 2" show="verify" /></ClientOnly>

**Why it can't be broken.** Every box is the hash of the two boxes below it. Change anything and the box above changes too. And the one above that, all the way up to the root. But the root is signed, so it can't change.

Here an attacker swaps leaf 2 for their own value. The check ends at `5eb1`, not at the signed root `0dab`. Rejected.

<ClientOnly><MerkleFig plain label="The attacker swaps a leaf" show="attack" /></ClientOnly>

To get away with it, the hashes have to end at `0dab` again. So changing one value is not enough. The attacker has to change other branches too, so that it all matches again. They can, since they send the yellow values themselves. One of them or all three. But nothing tells them which values fit. They can only brute-force it: pick values, hash up, compare. Each try has a 1 in 2<sup>128</sup> chance to hit.

**So to change anything in the tree, they have to break the hash function.**

::: details Side quest: what SLH-DSA really does with trees
We're oversimplifying here. Real SLH-DSA doesn't have one WOTS+ key. It has many.

Their public keys are the leaves of a tree like this one. Each small grid in the picture is one WOTS+ key from step 2. Hash its chain ends together and you get its public key. That's one leaf.

<ClientOnly><MerkleFig label="Eight WOTS+ keys, one root" /></ClientOnly>

Now one root stands for eight one-time keys. So you can sign eight values instead of one. And nobody has to keep a list of your public keys. The root is enough.

SLH-DSA stacks such trees. A WOTS+ key in one tree signs the root of the next tree. The WOTS+ keys at the very bottom each sign one tree of secrets, which is what step 4 builds.
:::

So one WOTS+ signature can cover a whole tree. One problem is left. A signed tree doesn't sign your message yet.

## 4. FORS signs the changing message

The fix is **FORS**<sup><a id="ref-fors" href="#note-fors" role="doc-noteref" aria-label="Footnote 5, FORS definition">[5]</a></sup>. It's a second signature scheme inside SLH-DSA, and it's the one that signs your message.

- A FORS key is a huge pile of secrets.
- To sign a message, you reveal a few of them.
- The hash of the message decides which ones.
- Every signature gives a few more secrets away. So over time the key gets weaker.

That sounds bad, but it's fine, thats why SLH-DSA has **a lot** of FORS keys.

The secrets sit in trees like the one in step 3. Their hashes are the leaves, and a WOTS+ key signs the top.

Lets build a FORS key, for our toy example, first make four rows of eight random <span class="slh-secret">secrets</span>, numbered 0 to 7 in each row. Those 32 secrets are the **FORS secret key**.

Hash each secret. The eight hashes of a row are the leaves of a tree, like in step 3. That gives four roots. Hash them together. That's the **FORS public key**, the value a WOTS+ key signs. Four trees make a forest. That's the forest in FORS.

<ClientOnly><ForsTreeFig label="How the FORS public key is formed" /></ClientOnly>

Let's sign `release v1.0.0`. Hash it and cut the first 12 bits<sup><a id="ref-bit" href="#note-bit" role="doc-noteref" aria-label="Footnote 6, bit definition">[6]</a></sup> into four chunks of three. Each chunk is a number from 0 to 7, one per row.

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

So FORS doesn't break at once. It gets a bit weaker with every signature. That's why it's called a **few-time signature**.

**Why is that good enough?** A real SLH-DSA-SHA2-128s FORS key has 14 rows of 4,096 secrets. After two signatures the attacker knows at most two per row. A forgery needs a known secret in all 14 rows. That's a chance of 1 in 2<sup>154</sup> per try.

**Which FORS key gets used?** There isn't just one. SLH-DSA-SHA2-128s has 2<sup>63</sup> FORS keys, each signed by its own WOTS+ key. Step 5 shows how. To sign, you hash your message with your public key. That's the message **digest**<sup><a id="ref-digest" href="#note-digest" role="doc-noteref" aria-label="Footnote 7, digest definition">[7]</a></sup>. One part of it picks the FORS key. The rest picks the secrets.

So nobody keeps a counter of used keys. That's the "stateless" in SLH-DSA. Two messages can land on the same FORS key. That's fine, it can take a few.

::: details None of this lives on disk
2<sup>63</sup> FORS keys, each with 57,344 secrets. Nobody can store that. And nobody does.

Your secret key is tiny. At its core is one random value, the **secret seed**. Every secret is made from it on the fly:

`secret = hash(secret seed, address)`

The address says which FORS key, which row and which secret. Same seed, same address, same secret. Every time.

So signing works like this:

1. The digest picks a FORS key.
2. You make all its secrets from the seed and build its trees.
3. You reveal the picked secrets with their neighbours.
4. You throw the rest away.

Next time that key is picked, you just build it again. That's why the whole secret key of SLH-DSA-SHA2-128s is only 64 bytes.
:::

Here is an interactive demo with a bigger toy, eight rows of 22 secrets. Try this:

1. Press **Sign**, then **Brute-force**. It just keeps counting. Press **Stop**.
2. Press **× 10** to sign ten more messages with the same key. **Brute-force** again. Now it finds one, usually within a few thousand tries. **Forge** it.

<ClientOnly><ForsLab /></ClientOnly>

## 5. Putting it all together

Now stack it all up. The demo below is a toy with small numbers.

- **The top tree** is a tree like in step 3. Its 4 leaves are the public keys of 4 WOTS+ keys. Its root is your **public key**.
- **Each WOTS+ key signs the root of a tree one layer down.** There are three layers: 1 tree, then 4, then 16. Together they are the **hypertree**.
- **Under each of the 64 bottom WOTS+ keys sits one FORS key** from step 4. It signs your message.

A WOTS+ signature together with its neighbours in the tree is called an **XMSS**<sup><a id="ref-xmss" href="#note-xmss" role="doc-noteref" aria-label="Footnote 8, XMSS definition">[8]</a></sup> signature. The demo uses that name.

So a signature is a chain of signatures, from your message up to your public key. The demo walks you through it:

1. Press **Next** to go through one signature, step by step.
2. Type your own message and press **Sign**. It takes a different path.

<ClientOnly><SlhLab /></ClientOnly>

The bar in the demo shows the parts of the signature and their sizes. For the toy that's **2,048 bytes**.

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

One signature has `R` (1 value), the FORS part (182 values) and 7 XMSS layers (44 values each). Each value is 16 bytes, so that's 491 × 16 = **7,856 bytes**. [FIPS 205, Table 2](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.205.pdf#page=53)

`R` is a hash of your message and a secret from your key. It goes into the message digest. In the demo's bar it's the first part, "picks the path".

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
    <li id="note-fors" tabindex="-1">
        <strong>FORS</strong> stands for <em>Forest of Random Subsets</em>. It signs part of the message digest by revealing one secret and its Merkle path per tree. Reusing the same forest can expose more of its secrets.
        <a href="#ref-fors" role="doc-backlink" aria-label="Back to FORS in section 4">↩</a>
    </li>
    <li id="note-bit" tabindex="-1">
        <strong>Bit</strong>: the smallest piece of data, a 0 or a 1. Three bits count from 0 (<code>000</code>) to 7 (<code>111</code>). One hex digit is four bits.
        <a href="#ref-bit" role="doc-backlink" aria-label="Back to bit in section 4">↩</a>
    </li>
    <li id="note-digest" tabindex="-1">
        <strong>Digest</strong>: the output of a hash function. In SLH-DSA, the message digest is the hash of your message together with your public key and <code>R</code>, a value made from your message and your secret key.
        <a href="#ref-digest" role="doc-backlink" aria-label="Back to digest in section 4">↩</a>
    </li>
    <li id="note-xmss" tabindex="-1">
        <strong>XMSS</strong> stands for <em>eXtended Merkle Signature Scheme</em>. In SLH-DSA, an XMSS signature combines a WOTS+ signature with the Merkle path from its public key to the tree root.
        <a href="#ref-xmss" role="doc-backlink" aria-label="Back to XMSS in section 5">↩</a>
    </li>
</ol>
