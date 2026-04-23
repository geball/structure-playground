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
 * A list of all posts, shown as a plain document type list.
 * Clicking a post opens the editor as usual.
 */
const allPosts = (S: StructureBuilder) =>
  S.listItem()
    .title('All Posts')
    .schemaType('post')
    .child(
      S.documentTypeList('post')
        .title('All Posts')
        .defaultOrdering([{field: '_createdAt', direction: 'desc'}]),
    )

/**
 * Posts grouped by author. First shows a list of authors, then a list of
 * posts filtered by that author. Posts can be edited directly from here.
 */
const postsByAuthor = (S: StructureBuilder) =>
  S.listItem()
    .title('Posts by Author')
    .child(
      S.documentTypeList('author')
        .title('Posts by Author')
        .child((authorId) =>
          S.documentList()
            .title('Posts')
            .schemaType('post')
            .filter('_type == "post" && author._ref == $authorId')
            .params({authorId})
            .defaultOrdering([{field: 'publishedAt', direction: 'desc'}])
            .canHandleIntent(
              (intentName, params) => intentName === 'edit' && params.type === 'post',
            ),
        ),
    )

/**
 * Posts grouped by the year they were published. Uses the Sanity client from
 * the structure context to discover which years actually contain posts.
 */
const postsByYear = (S: StructureBuilder, context: ResolverContext) =>
  S.listItem()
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
                S.documentList()
                  .id(`posts-year-${year}-list`)
                  .title(`Posts from ${year}`)
                  .schemaType('post')
                  .filter(
                    '_type == "post" && dateTime(publishedAt) >= dateTime($start) && dateTime(publishedAt) < dateTime($end)',
                  )
                  .params({
                    start: `${year}-01-01T00:00:00Z`,
                    end: `${year + 1}-01-01T00:00:00Z`,
                  })
                  .defaultOrdering([{field: 'publishedAt', direction: 'desc'}])
                  .canHandleIntent(
                    (intentName, params) => intentName === 'edit' && params.type === 'post',
                  ),
              ),
          ),
        )
    })

/**
 * Posts grouped by category.
 */
const postsByCategory = (S: StructureBuilder) =>
  S.listItem()
    .title('Posts by Category')
    .child(
      S.documentTypeList('category')
        .title('Posts by Category')
        .child((categoryId) =>
          S.documentList()
            .title('Posts')
            .schemaType('post')
            .filter('_type == "post" && $categoryId in categories[]._ref')
            .params({categoryId})
            .defaultOrdering([{field: 'publishedAt', direction: 'desc'}])
            .canHandleIntent(
              (intentName, params) => intentName === 'edit' && params.type === 'post',
            ),
        ),
    )

/**
 * Recently published posts (last 30 days).
 */
const recentPosts = (S: StructureBuilder) =>
  S.listItem()
    .title('Recent Posts')
    .child(
      S.documentList()
        .title('Recent Posts')
        .schemaType('post')
        .filter(
          '_type == "post" && defined(publishedAt) && dateTime(publishedAt) > dateTime(now()) - 60*60*24*30',
        )
        .defaultOrdering([{field: 'publishedAt', direction: 'desc'}])
        .canHandleIntent((intentName, params) => intentName === 'edit' && params.type === 'post'),
    )

/**
 * Unpublished posts — those without a `publishedAt` date.
 */
const unpublishedPosts = (S: StructureBuilder) =>
  S.listItem()
    .title('Unpublished')
    .child(
      S.documentList()
        .title('Unpublished Posts')
        .schemaType('post')
        .filter('_type == "post" && !defined(publishedAt)')
        .canHandleIntent((intentName, params) => intentName === 'edit' && params.type === 'post'),
    )

export const structure: StructureResolver = (S, context) =>
  S.list()
    .title('Content')
    .items([
      // ---- Posts: multiple entry points ----
      S.listItem()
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
