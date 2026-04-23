import {defineConfig} from 'sanity'
import {structureTool} from 'sanity/structure'
import {visionTool} from '@sanity/vision'
import {schemaTypes} from './schemaTypes'
import {structure} from './structure'

export default defineConfig({
  name: 'default',
  title: 'Structure Playground',

  projectId: '9tpjemrz',
  dataset: 'production',

  plugins: [structureTool({structure}), visionTool()],

  schema: {
    types: schemaTypes,
    templates: (prev) => [
      ...prev,
      {
        id: 'post-by-author',
        title: 'Post by author',
        description: 'Create a new post pre-assigned to a specific author.',
        schemaType: 'post',
        parameters: [{name: 'authorId', type: 'string'}],
        value: (params: {authorId: string}) => ({
          author: {_type: 'reference', _ref: params.authorId},
        }),
      },
      {
        id: 'post-by-category',
        title: 'Post by category',
        description: 'Create a new post pre-assigned to a specific category.',
        schemaType: 'post',
        parameters: [{name: 'categoryId', type: 'string'}],
        value: (params: {categoryId: string}) => ({
          categories: [{_type: 'reference', _ref: params.categoryId, _key: params.categoryId}],
        }),
      },
      {
        id: 'post-by-year',
        title: 'Post in year',
        description: 'Create a new post with publishedAt set to the start of the given year.',
        schemaType: 'post',
        parameters: [{name: 'year', type: 'number'}],
        value: (params: {year: number}) => ({
          publishedAt: `${params.year}-01-01T00:00:00Z`,
        }),
      },
    ],
  },
})
