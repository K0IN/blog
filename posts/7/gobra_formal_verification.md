---
title: "I discovered Gobra and fell in love with proving my code"
date: 2026-12-12
description: I discovered Gobra and fell in love with proving my Go code instead of only testing it. It finds bugs my tests miss, and it is the pickiest way I know to define a problem for an AI.
layout: post
tags:
    - Go
    - Formal Verification
    - AI
aiAssisted: true
---

While working on [flotte](https://flotte.sh), I discovered [Gobra](https://github.com/viperproject/gobra), and I fell in love with proving my code instead of only testing it.

We use it to proof our [pam module](https://github.com/flotte-sh/pam/pull/1), to work as expected. Letting only users that present a correct and valid certificate, with the correct claims, and the correct sessions get into sudo.

Gobra is a verifier for Go, built at [ETH Zurich](https://gobra.ethz.ch/). You write down what should always be true about a function, and Gobra tries to prove it. \
Instead of a test that runs the code with the few inputs you came up with, a proof doesn't run anything: it reasons about every input and every path through the code at once. \
So green tests tell me that those cases work, and a proof tells me that **there is no case left that breaks it** (which is very strong).

## Let's say you want to write an access check

There are users and documents, and four rules about who may read what:

- a banned user can't read anything
- an admin can read everything
- the owner can read their own documents
- everybody can read public documents

That doesn't take long to write:

```go [access.go]
package docs

type User struct {
	ID     int
	Admin  bool
	Banned bool
}

type Document struct {
	OwnerID int
	Public  bool
	Body    string
}

func CanRead(user User, doc Document) (ok bool) {
	if user.Admin {
		return true
	}
	if user.Banned {
		return false
	}
	return doc.Public || doc.OwnerID == user.ID
}
```

Then I would write a test for every rule, a banned user gets turned away, an admin opens somebody else's private document, the owner opens their own, and a stranger gets the public one but not the private one. They all pass.

This is good but can we do better?

## But does it always hold?

A user is banned or not, an admin or not, the owner or not, and the document is public or not. That's four yes/no questions, so sixteen combinations, and my tests cover five of them. I could add more tests and hope that I think of the right ones.

What I do now instead is write down the rule itself, Gobra calls that a contract. 
So I will add a contract to my function like this (in comments):

```gobra [access.go]
// contract 1: a banned user never reads anything
// @ ensures user.Banned ==> !ok
func CanRead(user User, doc Document) (ok bool) {
```

`ensures` is what must be true when the function returns, and `==>` reads as "if this, then that". So if the user is banned, `ok` is false, for every user and every document.

Now I let Gobra check the file:

```console [terminal]
$ docker run --rm -v "$PWD":/work \
    ghcr.io/viperproject/gobra:v26.09 -i /work/access.go
Error at: </work/access.go:16:9> Postcondition might not hold.
Assertion user.Banned ==> !ok might not hold.
Gobra found 1 error.
```

Gobra doesn't tell me which case breaks the rule, only that it can't prove it. Did you find it?

It's the banned admin. `CanRead` asks about the admin flag first and returns `true` before it ever looks at the ban, and none of my tests has a user who is both. Gobra doesn't have to think of that case, because a proof has to hold for all sixteen.

This is the part I fell in love with. \
I don't have to be clever enough to come up with the right test.\
I only have to say what I want, and Gobra tells me whether the code really does it.

## The fix

The fix is to check the ban first. Here is the rest of the file with that fix, and with the handler that calls `CanRead`:

```gobra [access.go]
// contract 1: a banned user never reads anything
// @ ensures user.Banned ==> !ok
func CanRead(user User, doc Document) (ok bool) {
	if user.Banned {
		return false
	}
	if user.Admin {
		return true
	}
	return doc.Public || doc.OwnerID == user.ID
}
```

Gobra finds `0` errors now.\
It isn't free, though.\
Gobra proves what I wrote down, not what I meant ([shoutout to OpenAI](https://www.kcl.ac.uk/news/openais-navier-stokes-proof-called-into-question?utm_source=chatgpt.com) and [Lean](https://cr.yp.to/proofs/falseccp.html)) (this is hard btw).\
So I still write tests, I just don't rely on them alone anymore.

## Rules for code that isn't written yet

The contracts so far protect the code I have today. \
But next month somebody (or an AI) adds an export for admins, and nothing says that one has to respect the ban too.

So I write the rule down once, outside of the code, in a `spec.gobra`.

```gobra [spec.gobra]
package docs

// MayRead is the rule itself: who may read which document
ghost
decreases
pure func MayRead(user User, doc Document) bool {
	return !user.Banned && (user.Admin || doc.Public || doc.OwnerID == user.ID)
}

// rule 1: a banned user never reads anything
ghost
requires user.Banned
ensures  !MayRead(user, doc)
decreases
func bannedNeverReads(user User, doc Document) {}

// an admin who is not banned may read everything
ghost
requires user.Admin && !user.Banned
ensures  MayRead(user, doc)
decreases
func adminMayRead(user User, doc Document) {}
```

`ghost` means it only exists for the proof, its not actaul code your program will include.\
`pure` means it has no side effects, so I can use it inside contracts.\
`decreases` says it terminates (this is required). \
The other two have no code at all, only a contract.\
`requires` is the other half of a contract, it's what has to be true before the call.\
So in the first one: if the user is banned, `MayRead` says no, and Gobra has to prove that for every user and every document. \
If somebody changes `MayRead` later and lets the admins in first again, Gobra reports it right in the spec file.

The code uses the same `requires`:

```gobra [access.go]
// Body is the only place that hands out a document
// @ requires MayRead(user, doc)
func Body(user User, doc Document) string {
	return doc.Body
}
```

Whoever calls `Body` has to prove `MayRead` first, or Gobra doesn't accept the call.

Then the export arrives:

```gobra [export.go]
package docs

// Export lets admins download every document
func Export(user User, doc Document) (status int, body string) {
	if !user.Admin {
		return 403, ""
	}
	return 200, Body(user, doc)
}
```

```console [terminal]
$ docker run --rm -v "$PWD":/work \
    ghcr.io/viperproject/gobra:v26.09 -p /work
Error at: </work/export.go:8:14> Precondition of call Body(user, doc) might not hold.
Assertion MayRead(user, doc) might not hold.
Gobra found 1 error.
```

It's the banned admin again, this time in code that somebody else wrote (`-p` checks the whole package). The fix is to check the ban too.

```gobra [export.go]
func Export(user User, doc Document) (status int, body string) {
	if !user.Admin || user.Banned {
		return 403, ""
	}
	return 200, Body(user, doc)
}
```

Anyone who gets past the `if` is an admin who isn't banned, so Gobra can prove `MayRead(user, doc)` directly. That's what `adminMayRead` promises (`ensures`) and what `Body` needs (`requires`).

### Can I check a contract halfway through a function?

Say somebody changes `Export` so anyone who isn't banned can export public documents. Gobra still reports `0` errors. `Body` only asks if you can **read** the document. I wanted only admins to **export** it.

Remember `adminMayRead` from `spec.gobra`? I can add one line to call it right where I want Gobra to check that I'm dealing with an admin.

```gobra [export.go]
func Export(user User, doc Document) (status int, body string) {
	if user.Banned {
		return 403, ""
	}
	if user.Admin || doc.Public {
		// @ adminMayRead(user, doc)
		return 200, Body(user, doc)
	}
	return 403, ""
}
```

At the `// @` line Gobra checks what `adminMayRead` requires (`user.Admin && !user.Banned`). If that holds, it can use what the contract promises (`MayRead(user, doc)`) on the next line. The call only exists during verification.

```console [terminal]
Precondition of call adminMayRead(user, doc) might not hold.
Assertion user.Admin might not hold.
```

The `|| doc.Public` lets a regular user into the export branch. Remove it and the same contract passes.

## Contracts, not only tests

> "A test specifies expected behavior through **concrete examples**, whereas a formal contract specifies behavioral requirements **over the entire admissible input domain**. It is difficult to express the intended semantics of a piece of software more precisely." \
> \- GPT-6.3-Astra (2026)

That matters even more when an AI writes the code. "Make the tests pass" is satisfied by the version with the bug. "A banned user never reads anything", written as a contract, is not, and there is no way to make it pass without solving the problem.

Also with AI we were able to proof our larger codebase (private) with Gobra completely, from reading db, over login, to issuing correct certs to a user.\
Proofs really help us, be confident about the work of AI, while giving us a language we can model our requirements in.

## Want to try it?

Gobra fits *really* nice into Go, and makes it really easy to write proofs.\
I also tried Lean myself, but Gobra is just so much easier to write and you don't have to think about converting Go to Lean code.\
Also cause the contracts live in comments, the code stays in sync with the proof, which is **very** nice.\
Getting started AI helped me a lot learning, and also automatically proofing parts of my code.\
I also recommend [The Gobra book](https://viperproject.github.io/gobra-book/), and there's a [VS Code extension](https://marketplace.visualstudio.com/items?itemName=viper-admin.gobra-ide) too.

## Also related: what's happening in the field

[Formalizing CPython and finding 400+ bugs](https://broyojo.com/python-formalization/)\
[(Google) AlphaProof formalizing Signal's protocol](https://deepmind.google/blog/introducing-alphaproof-code/)
