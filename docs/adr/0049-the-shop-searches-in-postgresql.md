# The shop searches in PostgreSQL

## The problem

ADR-0010 shipped the plain `q` filter of Medusa. It knows no Spanish, no accents and no order
of relevance, and it cannot count how many Products a filter would leave. Medusa now has a
Search Module with a provider for the PostgreSQL that the shop has already. So the reason
against a search service, one more container and one more pipeline to keep right, is gone.

## Decision

**`src/search/product.ts` declares one index, and Medusa keeps it.** The storefront asks
`POST /store/search` with the entity `product`.

- **The words are Spanish and without accents.** “jabon” finds “Jabones”. A migration of our
  module `information` makes the configuration, because the provider has only English.
- **The order of weight** is the title, then the Supplier Brand, the Latin name and the choices
  (“Rosa”), then the category and the text.
- **The filters** are the Supplier Brand, the Kind and the category, with a count for each value.
- **“Shown first” is a field to sort by.** A list that nobody sorted asks for
  `{ is_first: "DESC", title: "ASC" }`.
- **Medusa hides what a Shopper must not see.** It filters by `status` and
  `sales_channel_ids`, and the index has both for that.
- **Prices and stock are not in the index.** The tax depends on the Province, and the stock on
  the moment. The storefront reads them from the Store API for the Products that it shows.

The index follows events. Medusa sends one when a Product or a category changes. Our workflows
send `product-information.saved` and `supplier-brand.renamed`.

## Considered options

- **Meilisearch or Algolia.** Better with typing errors. But it is one more service to run, or a
  copy of the catalog at another company, for hundreds of Products.
- **Sort by price in the index.** The stored price has no tax, and two Products with other taxes
  can change places in another Province. So this waits for a need.

## Consequences

- A change reaches the search a moment after the shop, because an event carries it.
- Typing errors are a second question: ask with `typo_tolerance` only when the exact words find
  nothing. The provider compares loosely, and would mix in Products that nobody meant.
- A new field or a new weight makes a new version of the index. `medusa db:migrate` plans it, and
  the next start fills it while the old one answers.
- The database needs the extensions `unaccent` and `pg_trgm`. Both come with PostgreSQL.
