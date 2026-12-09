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
import AttackLab from './slh/AttackLab.vue'
import RealRun from './slh/RealRun.vue'
</script>

Lately there is a lot of movement in the crypto / security world, the [NSA advised anyone to transition to Post quantum Cryptography (PQC) algorithms](https://www.nsa.gov/Press-Room/Press-Releases-Statements/Press-Release-View/Article/4662430/nsa-advises-immediate-transition-to-post-quantum-cryptography-to-protect-nation/).\
There is a lot of speculation out there, why this is sunddenly happening, [Yes, P-256 is probably cooked](https://www.int08h.com/post/how-cooked-are-your-keys/), [Goldilocks and Elliptic Curve Cryptography](https://www.johndcook.com/blog/2026/12/06/ed448/), [Antrphics statement](https://www.anthropic.com/news/joint-statement-cryptography).

This prompted alot of projects to move to PQC and one tool (i really like) stood out: [minisign](https://jedisct1.github.io/minisign/).
There is a [great post from the creator of minisign](https://00f.net/2026/12/04/minisign2/) , on why they switched to SLH-DSA (SPHINCS+).

So i was intrigued, how does SLH-DSA work, how do they build a signing algorithm from "just a hash function", and how can this be secure?

> [!WARNING]  
> I'm not a cryptography expert, i migth get stuff wrong, this is only to show the concepts as i understand them.

## What we are building

A digital signature works like this: \
I have a **secret key**, and everybody else has my **public key**. With the **secret key** I can make a **signature** for a message and anyone can check with the public key if my **secret key** generated the signature.

SLH-DSA builds all of this out of one **hash function**.

What are the properties of this hash function:

- The same input always gives the same output.
- This is a one way operation, you can always go from input to output but you can never recover the input from the output (Forward is easy, backward is impossible).
- It can handle inputs from any length and returns an output of a fixed size.

Every below, is a toy (very small scale) example, in the real algo, this is ofcause scaled up.

## 1. Signing a data with a hash chain

First we build a **hash chain**. Pick a random <span class="slh-secret">secret</span> that only you know. Hash it. Then hash the result. And again, until you reach the length of the chain (in this example 15).

<span class="slh-secret">secret</span> → `hash(secret)` → `hash(hash(secret))` → …

Every value in the chain has a position. The secret is at position 0. Hash it once and you are at position 1. Hash it 3 times and you are at position 3. We stop at position 15.

The value at position 15 is your **public key**. You give it to everybody.

**Signing.** Let's sign the message `"banana"`. Hash it with SHA-256 and take the first hex digit.

`SHA-256("banana")` → `b493d483…` → first digit `b` → **11**

So you reveal the value at position 11. That value is your signature.

**Checking.** The verifier hashes `"banana"` too and also gets 11. So your value should sit at position 11, which is 4 hashes away from the end. They hash it 4 times. If the result is your public key, the signature is good.

**Why only you can sign.** Nobody else knows the values inside your chain. They only know the end. To get to position 11 from the end, they would have to hash backwards. That's impossible.

<ClientOnly><ChainDemo /></ClientOnly>

::: details Why can't the attacker sign "apple"?
Say you've only signed `"banana"`. The attacker has seen the value at position 11. Now they want to sign `"apple"`.

`SHA-256("apple")` → `3a7bd3e2…` → first digit `3` → **3**

They need the value at position 3. From position 11 they can only hash forward, to 12, 13, 14 and 15. They can't get back to 3.

> [!NOTE]
> If you're like me, you're probably screaming: "Wait, but they *can* go forward!"
>
> Right. Any message that lands on 12, 13, 14 or 15 can be signed by the attacker. And if your message lands on 1, they can sign almost anything. We fix this in step 2.
:::

## 2. Signing one value with WOTS+

**WOTS+**<sup><a id="ref-wots" href="#note-wots" role="doc-noteref" aria-label="Footnote 1, WOTS+ definition">[1]</a></sup> is the one-time signature scheme inside SLH-DSA. In step 1 we built one hash chain.\
Now lets build several side by side, one per digit. Each chain starts with its own <span class="slh-secret">secret</span> at position 0. Together, those starting values form the **secret key**. Hash the chain ends together, in order, to get your **public key**.

Each column in the pictures below is one chain. Each digit tells you which row to reveal in its column, from 0 to 15. Given the digits and the revealed values, anyone can finish the chains down to row 15 and hash the ends together. That reconstructs the WOTS+ public key.

You sign "`pay Bob 10 EUR`". First hash the message:

`hash("pay Bob 10 EUR")` → `9`, `f`, `e`, `2`

Each digit picks a row in its column. So you reveal rows 9, 15, 14 and 2.

<ClientOnly><WotsFig label="You sign" view="signer" :signed="['pay Bob 10 EUR']" /></ClientOnly>

**Now the attack.** An attacker has your signature and wants to sign a different message with it.

What do they have? Only the four values you revealed. From each one they can hash forward, so everything below it is theirs too. Everything above it stays unknown.

The attacker wants to sign `pay Mallory 1000 EUR`.

`hash("pay Mallory 1000 EUR")` →  `2`, `e`, `6`, `f`

- Column 1 needs row 2. You revealed row 9. No way back. **Blocked.**
- Column 2 needs row 14. You revealed row 15. **Blocked.**
- Column 3 needs row 6. You revealed row 14. **Blocked.**
- Column 4 needs row 15. You revealed row 2. Hash forward 13 times. Works.

<ClientOnly><WotsFig label="The attacker tries" :signed="['pay Bob 10 EUR']" target="pay Mallory 1000 EUR" /></ClientOnly>

The signature needs all four, so the forgery fails.

But the attacker can just try other amounts. Keep going until every digit is the same or higher than yours. Then every column only needs hashing forward. `pay Mallory 35 EUR` has the digits `e`,`f`,`e`,`a`. All four are reachable.

<ClientOnly><WotsFig label="The attacker tries other amounts" :signed="['pay Bob 10 EUR']" target="pay Mallory 35 EUR" /></ClientOnly>

**The fix is a checksum.** You get two more columns. For each digit, count the steps left to row 15. Add them up. For `9`, `f`, `e`, `2` that's `6` + `0` + `1` + `13` = `20`, or `14` in hex. Those two digits are signed in the extra columns, the same way as the others.

Now a higher message digit means fewer steps left. So the sum gets smaller. A smaller sum needs an earlier row in at least one checksum column.

Same forgery as before, now with the checksum. Its sum is `07`. You signed `14`. The first checksum column needs row 0, but you revealed row 1.

<ClientOnly><WotsFig label="Same forgery, with checksum" checksum :signed="['pay Bob 10 EUR']" target="pay Mallory 35 EUR" /></ClientOnly>

**Why does a WOTS+ key only sign one message?** So far you signed one message with your key. What if you sign a second one with the same key?

Every signature reveals one value per column. And from a revealed value, everything below it can be computed.

You sign a second message with the same key, `pay Carol 25 EUR`. Its digits are `4`,`c`,`7`,`5`. Look at column 1. The first signature revealed row `9`. The second one reveals row `4`. Now the attacker knows everything from row `4` down, not just from row `9`.

That happens in every column. The attacker always keeps the earlier of the two values. So each signature gives away more of the key.

Once enough is known, some message fits completely into the known part. Here the fourth try already does.

<ClientOnly><WotsFig label="Two signatures, one key" checksum :signed="['pay Bob 10 EUR', 'pay Carol 25 EUR']" target="pay Mallory 4 EUR" /></ClientOnly>

**That's why a WOTS+ key signs exactly one message.**

Here is an interactive demo. Try this:

1. Press **Sign**. Then **Brute-force** and **Forge**. 
2. Turn on **Checksum chains**. **Brute-force** again. It just keeps counting (you should stop it at some point).
3. Press **Sign again, same key**. **Brute-force** and **Forge** again. 

<ClientOnly><WotsLab /></ClientOnly>

## 3. One WOTS+ public key becomes one leaf

So a WOTS+ key signs one message. So you need many keys. But nobody wants to keep a list of all your public keys.

The fix is a **Merkle tree**. It turns many public keys into one.

Make 8 WOTS+ keys. Each one is a full grid (the chains) from step 2, with its own secrets. They are the small grids at the bottom of the picture.

Remember step 2: hash the chain ends of a grid together and you get its public key. Do that for all 8. Each box in the bottom row is **the public key of one WOTS+ key**. These boxes are the **leaves**.

Now build the tree from the bottom up. Take two neighbours and hash them together. The result is the box above them.

`hash(a80c, bdda)` → `a3c6`

Do that for every pair. The eight leaves give four values. Then do the same with those four, and again with the two that are left.

`hash(a3c6, 019c)` → `cfcf`\
`hash(cfcf, 59f0)` → `0dab`

One value is left at the top. That's the **root**. It depends on all eight keys. Change any key and the root changes.

<ClientOnly><MerkleFig label="Eight keys, one root" /></ClientOnly>

So there are two kinds of public key now.

- **Each WOTS+ key has its own public key.** That's a leaf. It signs one message, then it's used up. Nobody needs to know it in advance.
- **The root is the tree's public key.** That's the one you hand out. It stands for all 8 WOTS+ keys at once. So it can sign 8 messages.

The real SLH-DSA public key is exactly such a root. It's the root of the tree at the very top, which we get to in step 5.

**Now you sign.** You pick key 2 and make a WOTS+ signature, like in step 2. Someone wants to check it. Let's call them the **verifier**. From that signature the verifier can compute the public key `d37e`. But it has never seen `d37e`. It only knows the root.

So you send three more values with the signature. They are the yellow boxes in the picture below: the neighbour at each level on the way up.

**The verifier checks.** It hashes its way up, one neighbour at a time.

- `hash(d37e, 0bd5)` → `019c`
- `hash(a3c6, 019c)` → `cfcf`
- `hash(cfcf, 59f0)` → `0dab`

It ends at `0dab`. That's the root it has. So key 2 is really one of yours.

This also makes it resistant to any change. Swap the key, or change one of the yellow values, and every hash above it comes out different. It would never end at `0dab`.

<ClientOnly><MerkleFig label="You sign with key 2, the verifier hashes up" show="verify" /></ClientOnly>

The three yellow values are called the **authentication path**. The WOTS+ signature and that path together are an **XMSS signature**<sup><a id="ref-xmss" href="#note-xmss" role="doc-noteref" aria-label="Footnote 2, XMSS definition">[2]</a></sup>.

::: details What if the attacker brings their own key?
The attacker makes their own WOTS+ key and claims it is your key 2. They send your three yellow values along.

Their public key is `9724`, not `d37e`. So every hash on the way up comes out different. It ends at `5eb1`, not at `0dab`. Rejected.

<ClientOnly><MerkleFig label="The attacker brings their own key" show="attack" /></ClientOnly>

To make it fit, they would need a different input that gives the same hash.
:::

Here is an interactive demo. Try this:

1. Click a key in the bottom row. The yellow boxes move with it.
2. Turn on **Use my own key as leaf**. The path turns red and the root no longer matches.

<ClientOnly><MerkleLab /></ClientOnly>

The one-time rule still applies to every WOTS+ key in the tree. SLH-DSA uses a randomized message hash to pick a bottom leaf (multiple times).

## 4. FORS signs the changing message

To fix WOTS+ one time signing constraint it doesn't sign your message, it signs one fixed value. The public **FORS**<sup><a id="ref-fors" href="#note-fors" role="doc-noteref" aria-label="Footnote 3, FORS definition">[3]</a></sup> key.

**What is a FORS key?** Like a WOTS+ key, it is a pair:

- The **FORS secret key** is a grid of random secrets, a few rows with the same number of secrets in each.
- The **FORS public key** is one hash, made from all of those secrets.

It signs by revealing some of its secrets, one per row. The difference to WOTS+: a FORS key can sign a "few times" (7 in SLH-DSA-SHA2-128s) before it gets weak. After 7 signatures a forger still needs about 2<sup>128</sup> guesses, the same strength the whole scheme aims for.

**Which FORS key gets used?** Every bottom WOTS+ key has its own FORS key under it. To sign, you hash your message together with a random value R. One part of that hash picks the bottom leaf, and with it the FORS key. The other part picks which secrets that FORS key reveals.

Different messages land on different FORS keys. But the pick is random, so two messages can land on the same one.

**So FORS has to survive being used a few times.**

Make 4 rows of 8 random <span class="slh-secret">secrets</span>. In each row they are numbered 0 to 7. Together, those 32 secrets are the **FORS secret key**.

For the public key, hash each secret. The 8 hashes of a row are the leaves of a tree, like in step 3. So every row gets its own tree and its own root. Hash the 4 roots together to get the **FORS public key**.

<ClientOnly><ForsTreeFig label="How the FORS public key is formed" /></ClientOnly>

To sign, you reveal one secret in each row. The message hash decides which one.

Hash the message. (for this example) Cut the first 12 bits into four chunks of 3 bits. Each chunk is a number from 0 to 7. One number per row.

`hash("release v1.0.0")` → `3`, `2`, `5`, `3`

- Row 1: reveal secret 3.
- Row 2: reveal secret 2.
- Row 3: reveal secret 5.
- Row 4: reveal secret 3.

The four secrets you revealed are the signature. Only you could have known them.

So a signature reveals exactly **one secret per row**, never more. Here that's 4. A real SLH-DSA-SHA2-128s FORS key has 14 rows of 4,096 secrets, so a signature reveals 14 of its 57,344 secrets.

**What exactly do you reveal, the secret or its hash?** The secret itself. Its hash is the leaf in the tree, and the verifier computes that. Once revealed, that secret is public for good.

<ClientOnly><ForsFig label="You sign" :signed="['release v1.0.0']" /></ClientOnly>

**The verifier checks.** With each secret you also send its neighbours in the tree, like the yellow values in step 3. The verifier hashes the secret and hashes its way up to the root of that row. It does that for all 4 rows. Then it hashes the 4 roots together.

That has to give your FORS public key. The verifier knows that key, because it's the fixed value the WOTS+ key signed.

Since everything in the Tree is signed a made-up secret would end at a different root, and so at a different public key. 
The important part here the secrets aren't connected. Revealing one tells you nothing about the others, so to attack it you must know all secrets that are on your verification path.

::: details What can an attacker do with one signature?
The attacker wants to sign `release v6.6.6-hacked`.

`hash("release v6.6.6-hacked")` → `3`, `4`, `4`, `4`

- Row 1 needs secret 3. You revealed secret 3. They have it.
- Rows 2, 3 and 4 need secrets you never revealed.

<ClientOnly><ForsFig label="The attacker tries" :signed="['release v1.0.0']" target="release v6.6.6-hacked" /></ClientOnly>

One row out of four is not enough. The forgery fails.

To get through, a message has to pick exactly your four revealed secrets. That's a chance of 1/8 × 1/8 × 1/8 × 1/8, or 1 in 4096.
:::

In WOTS+ one revealed value gave away everything below it. Here the secrets are independent. A second signature gives away three more secrets and nothing else.

To forge, the attacker needs exactly the secrets their message picks. But they can mix. After 279 tries they find a message that picks `5`, `2`, `7`, `3`. Three secrets from your second signature, one from your first.

<ClientOnly><ForsFig label="Two signatures, one key" :signed="['release v1.0.0', 'release v1.1.0']" target="release v6.6.6-evil #279" /></ClientOnly>

So FORS doesn't break at once. It gets a bit weaker with every signature. That's why it's called a **few-time signature**.

**Why is that good enough?** This toy example has 4 rows of 8 secrets. The real one has 14 rows of 4096 secrets. After two signatures the attacker has 2 of 4096 secrets per row and needs a hit in all 14 rows. That's a chance of 1 in 2<sup>154</sup>.

Here is an interactive demo. Try this:

1. Press **Sign**. Then **Brute-force**. With 8 rows of 22 secrets it just keeps counting. Press **Stop**.
2. Press **× 10** to sign ten more messages with the same key. **Brute-force** again. Now it finds one, usually within a few thousand tries. **Forge** it.

<ClientOnly><ForsLab /></ClientOnly>

This demo is one FORS key. SLH-DSA-SHA2-128s has 2<sup>63</sup> of them, one under every bottom leaf of the hypertree. Each one has 14 rows of 4,096 secrets.

None of this is stored. Every secret is computed from your secret seed and its position, only when a signature needs it. To sign, you build just the one FORS key your message lands on.

## 5. Putting it all together

First, how the real SLH-DSA-SHA2-128s is built. Start at the top.

- **Layer 6, the top tree** (1 tree, 512 WOTS+ keys). The keys are hashed together into one tree like in step 3. Its root is your **public key**.
- **Layer 5** (512 trees, 2<sup>18</sup> WOTS+ keys). Each key in layer 6 signs the root of one of these trees.
- **Layer 4** (2<sup>18</sup> trees, 2<sup>27</sup> WOTS+ keys). Same again, one layer down.
- **Layer 3** (2<sup>27</sup> trees, 2<sup>36</sup> WOTS+ keys).
- **Layer 2** (2<sup>36</sup> trees, 2<sup>45</sup> WOTS+ keys).
- **Layer 1** (2<sup>45</sup> trees, 2<sup>54</sup> WOTS+ keys).
- **Layer 0** (2<sup>54</sup> trees, 2<sup>63</sup> WOTS+ keys). Each tree still has 512 keys.
- **FORS** (2<sup>63</sup> FORS keys, 14 rows of 4,096 secrets each). Each bottom WOTS+ key signs one FORS key from step 4. One FORS key has 14 × 4,096 = 57,344 secrets of 16 bytes.
- **The message** (1). Its hash picks one of the FORS keys. That FORS key signs the message.

The 7 layers of trees together are called the **hypertree**.

So one signature is a chain. A FORS key signs the message. A WOTS+ key signs that FORS key. A WOTS+ key one layer up signs the root of that tree. And so on, up to the top root, your public key.

None of this is stored. To sign, you only build the one FORS key and the 7 trees on that path.

The demo below is the same thing, just small. The bottom row of squares shows its 64 FORS keys. Above them sit 16 small trees, then 4, then 1. Each tree has 4 WOTS+ keys instead of 512.

Start at **your message** and follow the highlighted line. Its hash picks a FORS key. That key signs the message. The square just above it is a WOTS+ public key. Its matching secret key signs the FORS public key.

Inside each tree, the yellow squares show the neighbour hashes. Hash up from the leaf, one neighbour at a time, just like in step 3. At the root, look straight up. The vertical line leads to a WOTS+ public key in the next tree. Its secret key signs the root below it. Follow the same pattern to the top. The final root must match the one in your published key.

<ClientOnly><SlhLab /></ClientOnly>

Hover over a square to see what it represents. In the **Verifier** table, compare the **Merkle root** in row 0 with the **WOTS+ input** in row 1. They're the same bytes.

**What's in one signature?** For SLH-DSA-SHA2-128s:

- R: 1 value.
- FORS: 14 secrets, each with 12 neighbours. 182 values.
- Hypertree: 7 layers, each one WOTS+ signature (35 chain values) and 9 neighbours. 308 values.

That's 491 values of 16 bytes each, 7,856 bytes in total.

## 6. TLDR

SLH-DSA is build from just hash functions.

From these we build hash chains, with them we build WOTS+ signatures, which are one time signatures. \
We use trees to sign multiple data with only one WOTS+ signature.\
For messages we want to sign we use FORS, which is also a tree like strucute with (alot) of secret values, the message picks which secret value we reveal.\
Revealed secret stays public and can be picked again. \
Reusing a FORS can expose more of its secrets, so SLH-DSA spreads signatures across *MANY* FORS and secrets.

## Definitions

<ol>
    <li id="note-wots" tabindex="-1">
        <strong>WOTS+</strong> stands for <em>Winternitz One-Time Signature Plus</em>. It uses hash chains to sign one distinct value per key pair.
        <a href="#ref-wots" role="doc-backlink" aria-label="Back to WOTS+ in section 2">↩</a>
    </li>
    <li id="note-xmss" tabindex="-1">
        <strong>XMSS</strong> stands for <em>eXtended Merkle Signature Scheme</em>. An XMSS signature combines a WOTS+ signature with the Merkle path from its public key to the tree root.
        <a href="#ref-xmss" role="doc-backlink" aria-label="Back to XMSS in section 3">↩</a>
    </li>
    <li id="note-fors" tabindex="-1">
        <strong>FORS</strong> stands for <em>Forest of Random Subsets</em>. It signs a message by revealing one secret per tree, and it can be used a few times before it gets weak.
        <a href="#ref-fors" role="doc-backlink" aria-label="Back to FORS in section 4">↩</a>
    </li>
</ol>
