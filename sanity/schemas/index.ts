import { siteSettings } from './siteSettings'
import { homePage } from './homePage'
import { program } from './program'
import { facility } from './facility'
import { teacher } from './teacher'

export { siteSettings, homePage, program, facility, teacher }

export const schemaTypes = [siteSettings, homePage, program, facility, teacher]

/* Documents that open directly as singletons in the desk structure — they
   never appear in the generic document lists. */
export const SINGLETON_TYPES = ['siteSettings', 'homePage']
