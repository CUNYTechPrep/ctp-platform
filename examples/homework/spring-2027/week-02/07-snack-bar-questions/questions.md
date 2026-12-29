## Question 1

The snack bar looks up a price by the name of the snack, all day long. What fits best?

- [ ] An array of snacks, searched from the start each time
- [x] A map from each name to its price
- [ ] A queue of snacks

**Why:** A map goes straight to the name. An array reads every snack before it, each time.

## Question 2

Two people buy the last pretzel at the same moment. Can both orders go through if nothing checks for it?

**Answer:** yes

**Why:** Both orders can read "1 left" before either one writes "0 left".

## Question 3

Write a function that adds up the prices of an order. An empty order costs 0.

## Question 4

Write a function that says whether a snack is on the menu. Capital letters don't count.

**Why:** Both names have to be made the same before they're compared.
