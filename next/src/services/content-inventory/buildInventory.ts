import { environment } from '@/src/environment'
import { serverEnvironment } from '@/src/environment.server'
import {
  getMunicipalServiceCategories,
  getMunicipalServices,
} from '@/src/services/city-account/getMunicipalServices'
import { mockedParsedCategories, mockedParsedDocuments } from '@/src/services/ginis/mocks'
import { getOfficialBoardParsedCategories } from '@/src/services/ginis/server/getOfficialBoardParsedCategories'
import { getOfficialBoardParsedList } from '@/src/services/ginis/server/getOfficialBoardParsedList'
import { shouldMockGinis } from '@/src/services/ginis/utils/shouldMockGinis'
import {
  AssetSlugEntityFragment,
  ContactsSectionFragment,
  FileBlockFragment,
  FileItemBlockFragment,
  PageInventoryEntityFragment,
  UploadFileEntityFragment,
  UrbanStudyPartItemFragment,
} from '@/src/services/graphql'
import { client } from '@/src/services/graphql/gql'
import { NalgooJobOffersResponse } from '@/src/services/nalgoo/nalgooJobOffers.fetcher'
import { getNalgooJobOffers } from '@/src/services/nalgoo/server/getNalgooJobOffers'
import { base64Encode } from '@/src/utils/base64'
import { isDefined } from '@/src/utils/isDefined'

import { FETCH_CHUNK_SIZE } from './config'
import {
  FaqInventoryData,
  Inventory,
  InventoryContact,
  InventoryContactType,
  InventoryEntry,
  InventoryEntryBase,
  InventoryFile,
  InventoryLink,
  InventoryOwner,
  InventoryTaxonomies,
  InventoryTaxonomy,
  InventoryType,
  JobOfferInventoryData,
  MunicipalServiceInventoryData,
} from './types'

// TODO: The paths are hardcoded the same way as in getLinkProps and next-sitemap.config.js, extract them once.
const getUrl = (path: string, siteUrl = environment.siteUrl) =>
  `${siteUrl.replace(/\/$/, '')}${path}`

const getFirstNonEmpty = (...values: (string | null | undefined)[]) =>
  values.find((value) => isDefined(value) && value.trim().length > 0) ?? undefined

/** Some dates are Strapi date fields (2026-08-03), the rest are datetimes - the api returns one format. */
const getIsoDate = (value: unknown) => {
  const date = value as string | null | undefined

  if (!date) {
    return null
  }

  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T00:00:00.000Z` : date
}

/**
 * Reads one content type in chunks. Sorted by id so the windows do not shift while fetching.
 */
const fetchAll = async <TItem>(
  fetchChunk: (variables: { start: number; limit: number }) => Promise<(TItem | null)[]>,
  start = 0,
): Promise<TItem[]> => {
  const chunk = await fetchChunk({ start, limit: FETCH_CHUNK_SIZE })
  const items = chunk.filter(isDefined)

  return chunk.length < FETCH_CHUNK_SIZE
    ? items
    : [...items, ...(await fetchAll(fetchChunk, start + FETCH_CHUNK_SIZE))]
}

/** Omits the type specific object entirely when the content type has nothing to add. */
const getTypeData = <T extends object>(data: T) =>
  Object.values(data).some(isDefined) ? data : undefined

/** Maps a Strapi upload to the shared file shape. `title` falls back to the file name, the same way FileRowCard does. */
const getFile = (file: UploadFileEntityFragment, title?: string | null): InventoryFile => ({
  id: file.documentId,
  url: file.url,
  title: getFirstNonEmpty(title, file.name) ?? file.name,
})

/** For content types that link uploads directly. Drops the nulls the api allows in every relation. */
const getFiles = (files: (UploadFileEntityFragment | null)[]): InventoryFile[] =>
  files.filter(isDefined).map((file) => getFile(file))

/** Every block that wraps an upload with an editor title - blocks.file, accordion file items, urban study parts. */
type FileBlock = FileBlockFragment | FileItemBlockFragment | UrbanStudyPartItemFragment

/**
 * For content types that attach uploads through a block adding an editor title. The block's own id is not exposed - the
 * identity of the file is the upload it points to, so entries reusing one upload share the same `id`.
 */
const getBlockFiles = (blocks: (FileBlock | null)[] | null | undefined): InventoryFile[] =>
  (blocks ?? [])
    .filter(isDefined)
    .map((block) => (block.media ? getFile(block.media, block.title) : null))
    .filter(isDefined)

/** An entry names its taxonomies by slug alone - the titles are listed once, in `taxonomies`. */
const getCategory = (category: { slug: string } | null | undefined) => category?.slug

/**
 * An entry has at most one owner, even though Strapi models admin groups as a many to many relation - the extra groups
 * are an editing permission, not a second owner, so only the first one is carried.
 */
const getOwner = (
  adminGroups: (InventoryOwner | null)[] | null | undefined,
): InventoryOwner | undefined => {
  const adminGroup = (adminGroups ?? []).filter(isDefined).at(0)

  return adminGroup ? { title: adminGroup.title, slug: adminGroup.slug } : undefined
}

/** Entries are keyed by type and documentId - the inventory lists one locale, so nothing else is needed. */
const getEntryId = (type: InventoryType, documentId: string) => `${type}:${documentId}`

/**
 * The part of an entry that is the same for every content type. `addedAt` unifies the various "published" dates - each
 * content type passes in its own one (addedAt, customPublishedAt, releaseDate), falling back to Strapi's publishedAt.
 */
const getBase = <TType extends InventoryType>(
  type: TType,
  entry: {
    documentId: string
    title: string
    summary?: string
    owner?: InventoryOwner
    addedAt?: unknown
    modifiedAt?: unknown
    files?: InventoryFile[]
  } & (
    | {
        path: string
        /** Only for content hosted elsewhere, i.e. the city account - everything else lives on this website. */
        siteUrl?: string
      }
    // Content that is not addressed by a path under a site root - the job offers Nalgoo hosts, and the FAQs, which
    // are rendered inside other pages and so have no url at all.
    | { url: string | null }
  ),
): InventoryEntryBase & { type: TType } => ({
  id: getEntryId(type, entry.documentId),
  type,
  url: 'url' in entry ? entry.url : getUrl(entry.path, entry.siteUrl),
  title: entry.title,
  summary: entry.summary,
  owner: entry.owner,
  addedAt: getIsoDate(entry.addedAt),
  modifiedAt: getIsoDate(entry.modifiedAt),
  // Undefined instead of an empty list, the same way the type specific keys are omitted when they hold nothing.
  files: entry.files?.length ? entry.files : undefined,
})

/**
 * Pages carry their files in the sections dynamic zone, so the file list sections and the file lists nested in
 * accordion items are flattened into one list, in the order they appear on the page. The other sections are selected
 * by their `__typename` alone.
 */
const getPageFiles = (sections: PageInventoryEntityFragment['sections']): InventoryFile[] =>
  getBlockFiles(
    (sections ?? []).filter(isDefined).flatMap<FileBlock | null>((section) => {
      if (section.__typename === 'ComponentSectionsFileList') {
        return section.fileList ?? []
      }

      if (section.__typename === 'ComponentSectionsAccordion') {
        return (section.flatText ?? []).filter(isDefined).flatMap((item) => item.fileList ?? [])
      }

      return []
    }),
  )

/** Links to the article entries of the inventory. */
const getArticleLinks = (
  articles: ({ documentId: string; slug: string; title: string } | null)[],
): InventoryLink[] | undefined => {
  const links = articles.filter(isDefined).map((article) => ({
    id: getEntryId('article', article.documentId),
    title: article.title,
    url: getUrl(`/spravy/${article.slug}`),
  }))

  return links.length > 0 ? links : undefined
}

type RegulationLink = { documentId: string; slug: string; regNumber: string }

/** A regulation is linked by its number - `fullTitle` is the legal wording and belongs to its own entry. */
const getRegulationLink = (regulation: RegulationLink): InventoryLink => ({
  id: getEntryId('regulation', regulation.documentId),
  title: regulation.regNumber,
  url: getUrl(`/vzn/${regulation.slug}`),
})

const getRegulationLinks = (
  regulations: (RegulationLink | null)[],
): InventoryLink[] | undefined => {
  const links = regulations.filter(isDefined).map((regulation) => getRegulationLink(regulation))

  return links.length > 0 ? links : undefined
}

/**
 * Assets a page links through its document sections, in the order the sections are rendered. Undefined instead of an
 * empty list, so that pages linking nothing do not carry an empty key.
 */
const getPageAssets = (
  sections: PageInventoryEntityFragment['sections'],
): InventoryLink[] | undefined => {
  const assets = (sections ?? [])
    .filter(isDefined)
    .flatMap<AssetSlugEntityFragment | null>((section) =>
      section.__typename === 'ComponentSectionsAssets' ? section.assets : [],
    )
    .filter(isDefined)
    .map((asset) => ({
      id: getEntryId('asset', asset.documentId),
      title: asset.title,
      url: getUrl(`/dokumenty/${asset.slug}`),
    }))

  return assets.length > 0 ? assets : undefined
}

/**
 * The contacts section groups its simple cards into one list per kind - flattened here into the order `Contacts`
 * renders them in, so a section's cards read the way a visitor sees them.
 */
const contactCardTypes = {
  addressContacts: 'address',
  openingHoursContacts: 'openingHours',
  emailContacts: 'email',
  phoneContacts: 'phone',
  webContacts: 'web',
  postalAddressContacts: 'postalAddress',
  billingInfoContacts: 'billingInfo',
  bankConnectionContacts: 'bankConnection',
} as const satisfies Record<string, InventoryContactType>

/**
 * The city account uses the same contacts section as this website, so the mapping is written against the generated
 * fragment without the fields that identify it as this Strapi's - the city account's rest api names its own
 * differently, and the mapping reads neither.
 */
type ContactsSection = Omit<
  ContactsSectionFragment,
  '__typename' | 'id' | 'titleLevelContactsSection'
>

/** The person and directions cards carry their own fields, so they are mapped separately from the simple ones. */
const getSectionContacts = (section: ContactsSection): InventoryContact[] => [
  ...Object.entries(contactCardTypes).flatMap(([key, type]) =>
    (section[key as keyof typeof contactCardTypes] ?? []).filter(isDefined).map((card) => ({
      type,
      customLabel: getFirstNonEmpty(card.overrideLabel),
      value: card.value,
    })),
  ),
  ...(section.personContacts ?? []).filter(isDefined).map((person) => ({
    type: 'person' as const,
    // The card is labelled with the person's name, so it has no `customLabel` the way the other cards do.
    name: person.title,
    email: getFirstNonEmpty(person.email),
    phone: getFirstNonEmpty(person.phone),
    subtext: getFirstNonEmpty(person.subtext),
  })),
  ...(section.directionsContact
    ? [
        {
          type: 'directions' as const,
          customLabel: getFirstNonEmpty(section.directionsContact.overrideLabel),
          address: section.directionsContact.address,
          parkingInfo: getFirstNonEmpty(section.directionsContact.parkingInfo),
          publicTransportInfo: getFirstNonEmpty(section.directionsContact.publicTransportInfo),
          barrierFreeInfo: getFirstNonEmpty(section.directionsContact.barrierFreeInfo),
          mapUrl: getFirstNonEmpty(section.directionsContact.iframeUrl),
        },
      ]
    : []),
]

/**
 * The contact cards of an entry, in the order they are rendered. Flattened into one list.
 */
const getContacts = (sections: (ContactsSection | null)[]): InventoryContact[] | undefined => {
  const contacts = sections.filter(isDefined).flatMap((section) => getSectionContacts(section))

  return contacts.length > 0 ? contacts : undefined
}

/** Picks the contacts sections out of a page's dynamic zone, the same way the assets and regulations are picked. */
const getPageContacts = (sections: PageInventoryEntityFragment['sections']) =>
  getContacts(
    (sections ?? [])
      .filter(isDefined)
      .flatMap((section) =>
        section.__typename === 'ComponentSectionsContactsSection' ? [section] : [],
      ),
  )

/** Regulations a page links through its regulation sections, the same way `getPageAssets` collects the assets. */
const getPageRegulations = (sections: PageInventoryEntityFragment['sections']) =>
  getRegulationLinks(
    (sections ?? [])
      .filter(isDefined)
      .flatMap((section) =>
        section.__typename === 'ComponentSectionsRegulations' ? section.regulations : [],
      ),
  )

const buildPages = async (): Promise<InventoryEntry[]> => {
  const pages = await fetchAll((variables) =>
    client.PagesInventory(variables).then((result) => result.pages),
  )

  return pages.map((page) => ({
    ...getBase('page', {
      ...page,
      path: `/${page.path}`,
      summary: getFirstNonEmpty(page.subtext, page.metaDescription),
      owner: getOwner(page.adminGroups),
      addedAt: page.publishedAt,
      modifiedAt: page.updatedAt,
      files: getPageFiles(page.sections),
    }),
    page: getTypeData({
      metaDescription: page.metaDescription ?? undefined,
      keywords: page.keywords ?? undefined,
      assets: getPageAssets(page.sections),
      regulations: getPageRegulations(page.sections),
      contacts: getPageContacts(page.sections),
    }),
  }))
}

const buildArticles = async (): Promise<InventoryEntry[]> => {
  const articles = await fetchAll((variables) =>
    client.ArticlesInventory(variables).then((result) => result.articles),
  )

  return articles.map((article) => ({
    ...getBase('article', {
      ...article,
      path: `/spravy/${article.slug}`,
      summary: getFirstNonEmpty(article.perex),
      owner: getOwner(article.adminGroups),
      addedAt: article.addedAt,
      modifiedAt: article.updatedAt,
      files: getBlockFiles(article.files),
    }),
    article: {
      category: getCategory(article.articleCategory),
      inbaRelease: article.inbaRelease
        ? {
            id: getEntryId('inba-release', article.inbaRelease.documentId),
            title: article.inbaRelease.title,
            url: getUrl(`/inba/vydania/${article.inbaRelease.slug}`),
          }
        : undefined,
      tags: article.tags.filter(isDefined).map(({ slug }) => slug),
    },
  }))
}

const buildAssets = async (): Promise<InventoryEntry[]> => {
  const assets = await fetchAll((variables) =>
    client.AssetsInventory(variables).then((result) => result.assets),
  )

  return assets.map((asset) => ({
    ...getBase('asset', {
      ...asset,
      path: `/dokumenty/${asset.slug}`,
      summary: getFirstNonEmpty(asset.description),
      owner: getOwner(asset.adminGroups),
      addedAt: asset.customPublishedAt ?? asset.publishedAt,
      modifiedAt: asset.updatedAt,
      files: getFiles(asset.files),
    }),
    asset: getTypeData({ category: getCategory(asset.assetCategory) }),
  }))
}

const buildRegulations = async (): Promise<InventoryEntry[]> => {
  const regulations = await fetchAll((variables) =>
    client.RegulationsInventory(variables).then((result) => result.regulations),
  )

  return regulations.map((regulation) => {
    // Cancelled either directly, or through an amendee that got cancelled - same rule as getRegulationMetadata.ts.
    const cancellation =
      regulation.cancellation ??
      regulation.amending.filter(isDefined).find((amendee) => isDefined(amendee.cancellation))
        ?.cancellation

    return {
      ...getBase('regulation', {
        ...regulation,
        path: `/vzn/${regulation.slug}`,
        title: `VZN ${regulation.regNumber} ${regulation.titleText}`,
        summary: regulation.fullTitle,
        addedAt: regulation.publishedAt,
        modifiedAt: regulation.updatedAt,
        // The main document first, the same order the page lists them in. Files of the amendments belong to their own
        // entries, so they are not repeated here.
        files: [getFile(regulation.mainDocument), ...getFiles(regulation.attachments)],
      }),
      regulation: {
        regNumber: regulation.regNumber,
        category: getCategory(regulation.regulationCategory),
        regRelations: getTypeData({
          amendments: getRegulationLinks(regulation.amendments),
          amending: getRegulationLinks(regulation.amending),
          // The same cancellation the validity is derived from - directly, or inherited from a cancelled amendee.
          cancelledBy: cancellation ? getRegulationLink(cancellation) : undefined,
          cancelling: getRegulationLinks(regulation.cancelling),
        }),
        validity: {
          isValid: !cancellation,
          effectiveFrom: getIsoDate(regulation.effectiveFrom),
          effectiveUntil: getIsoDate(cancellation?.effectiveFrom),
        },
      },
    }
  })
}

const buildInbaReleases = async (): Promise<InventoryEntry[]> => {
  const inbaReleases = await fetchAll((variables) =>
    client.InbaReleasesInventory(variables).then((result) => result.inbaReleases),
  )

  return inbaReleases.map((inbaRelease) => ({
    ...getBase('inba-release', {
      ...inbaRelease,
      path: `/inba/vydania/${inbaRelease.slug}`,
      summary: getFirstNonEmpty(inbaRelease.perex),
      addedAt: inbaRelease.releaseDate ?? inbaRelease.publishedAt,
      modifiedAt: inbaRelease.updatedAt,
      files: getBlockFiles(inbaRelease.files),
    }),
    'inba-release': getTypeData({ articles: getArticleLinks(inbaRelease.articles) }),
  }))
}

const buildUrbanStudies = async (): Promise<InventoryEntry[]> => {
  const urbanStudies = await fetchAll((variables) =>
    client.UrbanStudiesInventory(variables).then((result) => result.urbanStudies),
  )

  return urbanStudies.map((urbanStudy) => ({
    ...getBase('urban-study', {
      ...urbanStudy,
      path: `/uzemne-studie/${urbanStudy.slug}`,
      addedAt: urbanStudy.publishedAt,
      modifiedAt: urbanStudy.updatedAt,
      // The parts only group the files on the page, so the inventory flattens them into one list.
      files: getBlockFiles(
        urbanStudy.urbanStudyParts
          ?.filter(isDefined)
          .flatMap((part) =>
            part.__typename === 'ComponentSectionsUrbanStudyPart' ? (part.items ?? []) : [],
          ),
      ),
    }),
    'urban-study': getTypeData({
      year: urbanStudy.year ?? undefined,
      completionDate: urbanStudy.completionDate ?? undefined,
      category: getCategory(urbanStudy.urbanStudyCategory),
      state: getCategory(urbanStudy.urbanStudyState),
      regulations: getRegulationLinks(urbanStudy.regulations),
    }),
  }))
}

/**
 * Official board documents live in GINIS, not in Strapi. Only the currently published documents are listed.
 *
 * GINIS is reachable from the internal network only, so the mocked documents are used wherever the rest of the app
 * mocks it. `getOfficialBoardParsedList` swallows its own errors and returns nothing, so an unreachable GINIS costs the
 * inventory this content type instead of the whole snapshot.
 */
const buildOfficialBoard = async (): Promise<InventoryEntry[]> => {
  const documents = shouldMockGinis()
    ? mockedParsedDocuments
    : await getOfficialBoardParsedList({ publicationState: 'vyveseno' })

  return documents.map((document) => {
    // The board has no slugs - a document is addressed by its GINIS id, base64 encoded because it contains a `#`. The
    // entry is keyed by the encoded id too, so it matches the last segment of the url.
    const documentId = base64Encode(document.id)

    return {
      ...getBase('official-board', {
        documentId,
        path: `/uradna-tabula/${documentId}`,
        title: document.title,
        // Editors often repeat the title as the description, which would make every second entry carry it twice.
        summary:
          getFirstNonEmpty(document.description) === document.title
            ? undefined
            : getFirstNonEmpty(document.description),
        addedAt: document.publishedFrom,
        // GINIS does not track when a posted document was last changed, so the only date it has is when it went up.
        modifiedAt: document.publishedFrom,
      }),
      'official-board': {
        category: getFirstNonEmpty(document.categoryName),
        numberOfFiles: document.numberOfFiles,
        publishedUntil: getIsoDate(document.publishedTo) ?? undefined,
      },
    }
  })
}

/** The categories of a municipal service are named by slug too, the way this website's ones are. */
const getServiceCategories = (categories: { slug: string }[] | null | undefined) => {
  const slugs = (categories ?? []).map(({ slug }) => slug)

  return slugs.length > 0 ? slugs : undefined
}

/**
 * Municipal services are the city account's content, not this website's - each of them has its own page there, which is
 * what the entry's url points to.
 */
const buildMunicipalServices = async (): Promise<InventoryEntry[]> => {
  const services = await getMunicipalServices()

  return services.map((service) => ({
    ...getBase('municipal-service', {
      documentId: service.documentId,
      path: `/mestske-sluzby/${service.slug}`,
      siteUrl: serverEnvironment.cityAccountUrl,
      title: service.title,
      summary: getFirstNonEmpty(service.description),
      addedAt: service.publishedAt,
      modifiedAt: service.updatedAt,
    }),
    'municipal-service': getTypeData<MunicipalServiceInventoryData>({
      categories: getServiceCategories(service.categories),
      contacts: getContacts(service.sections ?? []),
    }),
  }))
}

/**
 * Nalgoo dates carry an offset (`2026-09-02T13:36:38+02:00`) while everything else in the inventory is in UTC. The
 * entries are sorted by comparing those strings, so an offset would place a job offer by its wall clock instead of its
 * instant - they are normalised here rather than in `getIsoDate`, which the other content types share.
 */
const getUtcDate = (value: string | null | undefined) => {
  const date = new Date(value ?? '')

  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

/** Nalgoo names the forms instead of slugging them, so the entry carries the names themselves. */
const getEmploymentForms = (jobOffer: NalgooJobOffersResponse) => {
  const names = jobOffer.employmentForms.map((form) => form.name)

  return names.length > 0 ? names : undefined
}

/**
 * Job offers are Nalgoo's content - the website only lists them, so an offer's url points to Nalgoo and the offers
 * returned without one are left out, there being nothing to send a visitor to.
 *
 * Nalgoo is a third party the inventory does not control, so a failed fetch costs this content type instead of the
 * whole snapshot, the same way an unreachable GINIS does.
 *
 * The offers come already trimmed, with the empty strings turned to null, from `getNalgooJobOffers` - the nulls become
 * undefined here, so the fields the offer doesn't fill in are left out of the entry, like in the other content types.
 */
const buildJobOffers = async (): Promise<InventoryEntry[]> => {
  let jobOffers: NalgooJobOffersResponse[]

  try {
    jobOffers = await getNalgooJobOffers()
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Content inventory: failed to read the job offers from Nalgoo.', error)

    return []
  }

  return jobOffers
    .map((jobOffer) => {
      const { url } = jobOffer

      if (!url) {
        return null
      }

      return {
        ...getBase('job-offer', {
          documentId: String(jobOffer.id),
          url,
          title: jobOffer.title,
          addedAt: getUtcDate(jobOffer.publishedOn),
          modifiedAt: getUtcDate(jobOffer.updatedOn),
        }),
        'job-offer': getTypeData<JobOfferInventoryData>({
          location: jobOffer.location ?? undefined,
          salary: jobOffer.salary ?? undefined,
          salaryInfo: jobOffer.salaryInfo ?? undefined,
          employmentForms: getEmploymentForms(jobOffer),
        }),
      }
    })
    .filter(isDefined)
}

/**
 * FAQs have no page of their own - they are rendered inside the pages listing them, so an entry carries no url and the
 * question and the answer alone.
 */
const buildFaqs = async (): Promise<InventoryEntry[]> => {
  const faqs = await fetchAll((variables) =>
    client.FaqsInventory(variables).then((result) => result.faqs),
  )

  return faqs.map((faq) => ({
    ...getBase('faq', {
      ...faq,
      url: null,
      owner: getOwner(faq.adminGroups),
      addedAt: faq.publishedAt,
      modifiedAt: faq.updatedAt,
    }),
    faq: getTypeData<FaqInventoryData>({
      body: getFirstNonEmpty(faq.body),
      category: getCategory(faq.faqCategory),
    }),
  }))
}

/** A taxonomy is only its identity here - what it is filed with is on the entries, which name it by its slug. */
const getTaxonomy = (values: ({ title: string; slug: string } | null)[]): InventoryTaxonomy[] =>
  values.filter(isDefined).map((value) => ({ title: value.title, slug: value.slug }))

/**
 * The board's categories come from GINIS, which names them instead of slugging them - `official-board.category` names
 * them the same way, by their title.
 */
const buildOfficialBoardCategories = async (): Promise<InventoryTaxonomy[]> => {
  const categories = shouldMockGinis()
    ? mockedParsedCategories
    : await getOfficialBoardParsedCategories()

  return categories.map((category) => ({ title: category.title }))
}

/** Every taxonomy of the website, listed whole so a consumer sees the values that nothing is filed under too. */
const buildTaxonomies = async (): Promise<InventoryTaxonomies> => {
  const [taxonomies, officialBoardCategories, municipalServiceCategories] = await Promise.all([
    client.TaxonomiesInventory(),
    buildOfficialBoardCategories(),
    getMunicipalServiceCategories(),
  ])

  return {
    officialBoardCategories,
    municipalServiceCategories: getTaxonomy(municipalServiceCategories),
    articleCategories: getTaxonomy(taxonomies.articleCategories),
    tags: getTaxonomy(taxonomies.tags),
    assetCategories: getTaxonomy(taxonomies.assetCategories),
    regulationCategories: getTaxonomy(taxonomies.regulationCategories),
    urbanStudyCategories: getTaxonomy(taxonomies.urbanStudyCategories),
    urbanStudyStates: getTaxonomy(taxonomies.urbanStudyStates),
    faqCategories: getTaxonomy(taxonomies.faqCategories),
  }
}

/**
 * Builds the inventory of everything on the website that has its own url. Published content only - the Strapi GraphQL
 * api returns published documents by default.
 *
 * Every content type is read in chunks (see `fetchAll`), the types side by side.
 */
export const buildInventory = async (): Promise<Inventory> => {
  const [
    pages,
    articles,
    assets,
    regulations,
    inbaReleases,
    urbanStudies,
    officialBoard,
    municipalServices,
    jobOffers,
    faqs,
    taxonomies,
  ] = await Promise.all([
    buildPages(),
    buildArticles(),
    buildAssets(),
    buildRegulations(),
    buildInbaReleases(),
    buildUrbanStudies(),
    buildOfficialBoard(),
    buildMunicipalServices(),
    buildJobOffers(),
    buildFaqs(),
    buildTaxonomies(),
  ])

  const entries = [
    ...pages,
    ...articles,
    ...assets,
    ...regulations,
    ...inbaReleases,
    ...urbanStudies,
    ...officialBoard,
    ...municipalServices,
    ...jobOffers,
    ...faqs,
  ].sort((a, b) => (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? ''))

  return { entries, taxonomies }
}
