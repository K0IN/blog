---
title: Maybe tickets suck.
date: 2026-12-21
description: Tickets are a great way to manage human work, but with AI this may change.
layout: post
tags:
    - Project management
    - Future
    - Legacy
    - AI
aiAssisted: false
---

> [!WARNING]  
> This is based on the experience I have working as a product owner and software engineer, your experience might differ.

For all of my professional life, I used tickets to track, distribute and document my work on our products.\
This worked great, we (my team) had little overhead, you take a ticket, it says what to be solved and why, you implement it, comment a summary of the changes, push your code, done. Everyone can later find the ticket again,  see what was done, which code was changed, why it was done that way (best case).\

> Some might even say code should always be self documenting, *I agree* but it can be **very** hard to find out, what the requirements are (and how not to break them), from just code.

Some companies might hold a spec or (technical) docs, which is good, but **I** never met anyone who does this in a small company (1-20 Developers).

But now there is AI, and all your requirements are in different tickets.
Most of the full system behavior lives in someone's head, to find all the caveats of a feature you have to find 5 tickets that are years apart, have weird titles or do not mention the feature at all.

And *maybe* your AI can find this, but do you really trust it to find everything correctly?

Even worse do you think it can reliable pick up small weird implementation details, where even humans would classify them as bugs?

## What I propose

> "Let's don't do tickets anymore." \- Me

Okay, but how can we make sure we can track work, while still having a single source of truth, that allows us to implement features with confidence, document test cases, make sure our agents can understand the full app?

> Let's just write specs

I know, revolutionary. \
What if instead of describing what needs to change in a ticket, we just change the description of how the application should behave?

Let's take a very simple example.

We have an online shop, and somewhere in our specification we have the following.

```md
## Orders

- A customer can place an order.
- An order is associated with a customer.
- An order is shipped to the customer's address.
- A customer can cancel an order before it has been shipped.
```

Now someone discovers that changing your address also changes the address of previously placed orders. We decide that this is undesired behavior.

Usually, I would create a ticket, describe the issue, add some acceptance criteria, assign it to someone and eventually close it.

Instead, I propose we open a pull request against our specification.

```diff
## Orders

- A customer can place an order.
- An order is associated with a customer.
-- An order is shipped to the customer's address.
+- An order is shipped to the customer's address at the time the order was placed.
+- Changing a customer's address must have no effect on existing orders.
- A customer can cancel an order before it has been shipped.
```

(note: you might still want to add some **why** into your specs I left it out for brevity, this **really** helps build a mental model)

We might also want to add a test case.

```md
### Changing the shipping address

Given a customer with address A
And an existing order
When the customer changes their address to B
Then the existing order must still be shipped to A
And subsequent orders must be shipped to B
```

Great, we can now review the change, discuss it, assign someone (or some agent) to implement it, approve it and track its progress.

Sounds an awful lot like a ticket, doesn't it?

The important part is what happens after we close it.


With tickets: we now have another piece of historical information somewhere in Jira.\
With a specification: we have an up-to-date description of how our application is supposed to behave in one place, up to date.

If, in five years (or with AI, maybe every month), someone decides to rewrite the entire order system, they don't need to know that we had this discussion five years ago.

They just read the specification.

## Where AI comes into play

Now, what if the person we assign to implement our changes is an AI agent?

It has access to:
- The current specification of our application.
- The proposed changes to the specification.
- The expected behavior, including edge cases.
- The existing implementation.
- The existing test suite.
- The entire history of design decisions.
It can implement the changes, generate automated tests based on our test cases, run them and open a pull request.

If something is unclear, it can open a discussion on the proposed specification.
What should happen if the customer explicitly requests a change to the shipping address of an existing order?

Good question. I didn't think about that.

We discuss it, update the specification and let the agent continue.

And the next time we work on this feature, neither I nor the agent have to remember that we had this discussion.

### AI & going wide

With AI we have the opportunity to discover or test many solutions in parallel and rework parts fast.\
So with a good spec it should be possible to do a lot more exploration of good solutions than we could viably do before.

## But nobody likes writing documentation

**Neither do I**.

And I think a big part of the reason is that documentation is usually additional work.

You write a ticket, implement the feature, write tests, update the documentation (hopefully) and close the ticket.

What I am proposing is that writing the documentation is the process of requesting a change.

You would have had to describe what you wanted anyway.

Maintaining a coherent specification of a large application is going to be hard!!!\
We will have conflicting requirements, outdated information, missing edge cases and people writing incredibly vague specifications.

But we already have all of these problems today.

We just distribute them across 15_000 Jira tickets and 6 engineers, and the one guy that left 3 years ago.

> [!WARNING]  
> Maybe I understood tickets wrong my whole life. But with AI, I think we have to reconsider, how our agents can generate the software we want to build.
