import type {StructureBuilder, StructureResolver} from 'sanity/structure'

/**
 * The context object passed to a `StructureResolver`. Derived from the
 * resolver signature itself so it stays in sync with whatever Sanity exports.
 */
type ResolverContext = Parameters<StructureResolver>[1]

/**
 * Document types that are handled in custom groups and should NOT appear
 * as top-level generic list items.
 */
const HANDLED_TYPES = ['post', 'author', 'category']

/**
 * A list of all posts. Uses `documentTypeList` so Sanity wires up the
 * default menu, "+" button, and intent handling for the `post` type.
 */
const allPosts = (S: StructureBuilder) =>
  S.listItem()
    .id('allPosts')
    .title('All Posts')
    .child(
      S.documentTypeList('post')
        .title('All Posts')
        .defaultOrdering([{field: '_createdAt', direction: 'desc'}]),
    )

/**
 * Posts grouped by author. The inner pane is a `documentTypeList('post')`
 * with a filter/param + a parameterized initial value template. Because we
 * use `documentTypeList` (not the bare `documentList`), Sanity automatically
 * builds the correct menu and create-intent plumbing from the schema — we
 * only override `initialValueTemplates` so the "+" button pre-populates the
 * currently selected author.
 */
const postsByAuthor = (S: StructureBuilder) =>
  S.listItem()
    .id('postsByAuthor')
    .title('Posts by Author')
    .child(
      S.documentTypeList('author')
        .title('Posts by Author')
        .child((authorId) =>
          S.documentTypeList('post')
            .id(`posts-by-author-${authorId}`)
            .title('Posts')
            .filter('_type == "post" && author._ref == $authorId')
            .params({authorId})
            .defaultOrdering([{field: 'publishedAt', direction: 'desc'}])
            .initialValueTemplates([S.initialValueTemplateItem('post-by-author', {authorId})]),
        ),
    )

/**
 * Posts grouped by the year they were published. Uses the Sanity client from
 * the structure context to discover which years actually contain posts.
 */
const postsByYear = (S: StructureBuilder, context: ResolverContext) =>
  S.listItem()
    .id('postsByYear')
    .title('Posts by Year')
    .child(async () => {
      const years = await getPostYears(context)

      return S.list()
        .title('Posts by Year')
        .items(
          years.map((year) =>
            S.listItem()
              .id(`posts-year-${year}`)
              .title(String(year))
              .child(
                S.documentTypeList('post')
                  .id(`posts-year-${year}-list`)
                  .title(`Posts from ${year}`)
                  .filter(
                    '_type == "post" && dateTime(publishedAt) >= dateTime($start) && dateTime(publishedAt) < dateTime($end)',
                  )
                  .params({
                    start: `${year}-01-01T00:00:00Z`,
                    end: `${year + 1}-01-01T00:00:00Z`,
                  })
                  .defaultOrdering([{field: 'publishedAt', direction: 'desc'}])
                  .initialValueTemplates([S.initialValueTemplateItem('post-by-year', {year})]),
              ),
          ),
        )
    })

/**
 * Posts grouped by category.
 */
const postsByCategory = (S: StructureBuilder) =>
  S.listItem()
    .id('postsByCategory')
    .title('Posts by Category')
    .child(
      S.documentTypeList('category')
        .title('Posts by Category')
        .child((categoryId) =>
          S.documentTypeList('post')
            .id(`posts-by-category-${categoryId}`)
            .title('Posts')
            .filter('_type == "post" && $categoryId in categories[]._ref')
            .params({categoryId})
            .defaultOrdering([{field: 'publishedAt', direction: 'desc'}])
            .initialValueTemplates([S.initialValueTemplateItem('post-by-category', {categoryId})]),
        ),
    )

/**
 * Recently published posts (last 30 days). No "+" button — a brand-new post
 * is not guaranteed to fall within the last 30 days.
 */
const recentPosts = (S: StructureBuilder) =>
  S.listItem()
    .id('recentPosts')
    .title('Recent Posts')
    .child(
      S.documentTypeList('post')
        .id('recentPostsList')
        .title('Recent Posts')
        .filter(
          '_type == "post" && defined(publishedAt) && dateTime(publishedAt) > dateTime(now()) - 60*60*24*30',
        )
        .defaultOrdering([{field: 'publishedAt', direction: 'desc'}])
        .initialValueTemplates([]),
    )

/**
 * Unpublished posts — those without a `publishedAt` date. Same reasoning as
 * Recent Posts: no meaningful template, so no "+" button.
 */
const unpublishedPosts = (S: StructureBuilder) =>
  S.listItem()
    .id('unpublishedPosts')
    .title('Unpublished')
    .child(
      S.documentTypeList('post')
        .id('unpublishedPostsList')
        .title('Unpublished Posts')
        .filter('_type == "post" && !defined(publishedAt)')
        .initialValueTemplates([]),
    )

export const structure: StructureResolver = (S, context) =>
  S.list()
    .title('Content')
    .items([
      // ---- Posts: multiple entry points ----
      S.listItem()
        .id('posts')
        .title('Posts')
        .child(
          S.list()
            .title('Posts')
            .items([
              allPosts(S),
              recentPosts(S),
              unpublishedPosts(S),
              S.divider(),
              postsByAuthor(S),
              postsByCategory(S),
              postsByYear(S, context),
            ]),
        ),

      S.divider(),

      // ---- Authors ----
      S.documentTypeListItem('author').title('Authors'),

      // ---- Categories ----
      S.documentTypeListItem('category').title('Categories'),

      S.divider(),

      // ---- Any remaining document types (in case new types are added) ----
      ...S.documentTypeListItems().filter(
        (listItem) => !HANDLED_TYPES.includes(listItem.getId() as string),
      ),
    ])

/**
 * Helper: fetch the distinct years that posts have been published in.
 * Uses the client from the structure context so no extra dependencies or
 * hardcoded projectId/dataset are needed. Falls back to a reasonable range
 * if the query fails or returns nothing.
 */
async function getPostYears(context: ResolverContext): Promise<number[]> {
  try {
    const client = context.getClient({apiVersion: '2024-01-01'})

    const publishedAts = await client.fetch<string[]>(
      `*[_type == "post" && defined(publishedAt)].publishedAt`,
    )

    const distinct = Array.from(
      new Set(
        (publishedAts || [])
          .map((value) => {
            const date = new Date(value)
            return Number.isNaN(date.getTime()) ? null : date.getUTCFullYear()
          })
          .filter((y): y is number => y !== null),
      ),
    ).sort((a, b) => b - a)

    if (distinct.length > 0) {
      return distinct
    }
  } catch {
    // fall through to default
  }

  // Default: show the current year and the previous four years.
  const currentYear = new Date().getUTCFullYear()
  return [0, 1, 2, 3, 4].map((offset) => currentYear - offset)
}
