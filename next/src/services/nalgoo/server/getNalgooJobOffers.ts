import { NalgooJobOffersResponse } from '@/src/services/nalgoo/nalgooJobOffers.fetcher'
import { isDefined } from '@/src/utils/isDefined'

/** Nalgoo's offer before it is checked - any field can be missing or of a different type */
type RawNalgooJobOffer = { [Key in keyof NalgooJobOffersResponse]?: unknown }

/** Nalgoo pads some strings, and leaves some of them null or empty. */
const getTrimmedString = (rawValue: unknown) => {
  if (typeof rawValue !== 'string') return null

  const trimmedValue = rawValue.trim()

  return trimmedValue.length > 0 ? trimmedValue : null
}

const getEmploymentForms = (rawForms: unknown) => {
  if (!Array.isArray(rawForms)) return []

  return rawForms.flatMap((rawForm: { id?: unknown; name?: unknown } | null) => {
    const name = getTrimmedString(rawForm?.name)

    return typeof rawForm?.id === 'number' && name ? [{ id: rawForm.id, name }] : []
  })
}

/**
 * Some offers can have missing or malformed fields, therefore we normalise
 * all fields to ensure consistent structure and avoid runtime errors.
 * An offer without an id or a title can't be listed and is left out.
 */
const normalizeJobOffer = (
  rawJobOffer: RawNalgooJobOffer | null,
): NalgooJobOffersResponse | null => {
  const title = getTrimmedString(rawJobOffer?.title)

  if (!rawJobOffer || typeof rawJobOffer.id !== 'number' || !title) {
    // eslint-disable-next-line no-console
    console.warn(
      'Nalgoo returned a job offer without an id or a title, leaving it out.',
      rawJobOffer?.id,
    )

    return null
  }

  return {
    id: rawJobOffer.id,
    title,
    language: getTrimmedString(rawJobOffer.language) ?? '',
    featured: rawJobOffer.featured === true,
    publishedOn: getTrimmedString(rawJobOffer.publishedOn) ?? '',
    updatedOn: getTrimmedString(rawJobOffer.updatedOn) ?? '',
    location: getTrimmedString(rawJobOffer.location),
    salary: getTrimmedString(rawJobOffer.salary),
    salaryInfo: getTrimmedString(rawJobOffer.salaryInfo),
    url: getTrimmedString(rawJobOffer.url),
    employmentForms: getEmploymentForms(rawJobOffer.employmentForms),
    fields: Array.isArray(rawJobOffer.fields) ? rawJobOffer.fields : [],
  }
}

/**
 * Reads the job offers straight from Nalgoo, for the server side callers - the browser goes through
 * `/api/nalgoo/nalgooJobOffers` instead, so the api key never leaves the server.
 *
 * The key is read here rather than from `serverEnvironment`, whose `assertEnv` throws while the module loads - an
 * environment without the key would take down everything else importing it, instead of costing the inventory the job
 * offers alone.
 *
 * Documentation: https://doc.echoapi.com/docs/detail/3e0967471402000?target_id=2085ccd97d4002
 */
export const getNalgooJobOffers = async (): Promise<NalgooJobOffersResponse[]> => {
  const apiKey = process.env.NALGOO_API_KEY

  if (!apiKey) {
    throw new Error('Missing environment variable: NALGOO_API_KEY')
  }

  const response = await fetch(`https://ats.nalgoo.com/api/v3/organizations/${apiKey}/jobs`)

  if (!response.ok) {
    throw new Error(`Nalgoo returned ${response.status} ${response.statusText}`)
  }

  const data: unknown = await response.json()

  if (!Array.isArray(data)) {
    throw new Error('Unexpected response from Nalgoo: not an array')
  }

  return data
    .map((rawJobOffer: RawNalgooJobOffer | null) => normalizeJobOffer(rawJobOffer))
    .filter(isDefined)
}
