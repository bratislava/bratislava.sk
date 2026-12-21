import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Combobox,
  ComboboxOption,
  Field,
  Flex,
  Loader,
  Typography,
} from '@strapi/design-system'
import { ChevronDown, ChevronRight, Download, Duplicate, ExternalLink, Pencil } from '@strapi/icons'
import { useFetchClient, useNotification } from '@strapi/strapi/admin'
import { Link, useHref } from 'react-router-dom'

import {
  downloadCsv,
  getAdminBaseUrl,
  getErrorMessage,
  type Locale,
  selectStyle,
  toDelimited,
} from './utils'

/**
 * View-only tree of pages built from their parentPage relation (childPages is its inverse side).
 * Backend is in src/page-tree.
 */

type Page = {
  documentId: string
  title: string
  /** Frontend path, including the locale prefix */
  path: string | null
  parentDocumentId: string | null
  isPublished: boolean
}

type PageNode = Page & {
  children: PageNode[]
}

const byTitle = (a: Page, b: Page) => a.title.localeCompare(b.title, 'sk')

/**
 * Builds the tree from the flat list of pages. A page whose parent page does not exist in the locale is shown as a
 * top-level page. Pages whose chain of parents ends in a cycle are not reachable from any top-level page, they are
 * returned separately.
 */
const buildTree = (pages: Page[]) => {
  const pageIds = new Set(pages.map((page) => page.documentId))
  const childrenByParentId = new Map<string, Page[]>()
  const topLevelPages: Page[] = []

  pages.forEach((page) => {
    if (page.parentDocumentId && pageIds.has(page.parentDocumentId)) {
      const siblings = childrenByParentId.get(page.parentDocumentId) ?? []
      siblings.push(page)
      childrenByParentId.set(page.parentDocumentId, siblings)
    } else {
      topLevelPages.push(page)
    }
  })

  const visited = new Set<string>()
  const toNode = (page: Page): PageNode => {
    visited.add(page.documentId)

    return {
      ...page,
      children: (childrenByParentId.get(page.documentId) ?? []).sort(byTitle).map(toNode),
    }
  }

  const tree = topLevelPages.sort(byTitle).map(toNode)
  const unreachable: PageNode[] = pages
    .filter((page) => !visited.has(page.documentId))
    .sort(byTitle)
    .map((page) => ({ ...page, children: [] }))

  return { tree, unreachable }
}

/**
 * All nodes in the order they are displayed, each with the documentIds of its ancestors
 */
const flattenTree = (
  nodes: PageNode[],
  ancestors: string[] = []
): { node: PageNode; ancestors: string[] }[] =>
  nodes.flatMap((node) => [
    { node, ancestors },
    ...flattenTree(node.children, [...ancestors, node.documentId]),
  ])

/**
 * Leaves out unpublished pages, except those that have a published page under them, so that the tree keeps its
 * structure
 */
const filterPublished = (nodes: PageNode[]): PageNode[] =>
  nodes.flatMap((node) => {
    const children = filterPublished(node.children)
    return node.isPublished || children.length > 0 ? [{ ...node, children }] : []
  })

/**
 * documentIds of all parent pages of a page, from its parent up
 */
const getAncestorIds = (pages: Page[], documentId: string) => {
  const parentIdById = new Map(pages.map((page) => [page.documentId, page.parentDocumentId]))
  const ancestors: string[] = []
  let parentId = parentIdById.get(documentId) ?? null
  // The check of already visited pages stops at a cycle in parent pages
  while (parentId && parentIdById.has(parentId) && !ancestors.includes(parentId)) {
    ancestors.push(parentId)
    parentId = parentIdById.get(parentId) ?? null
  }

  return ancestors
}

// Clicks on links in a row should not collapse the page
const stopPropagation = (event: MouseEvent) => event.stopPropagation()

const getRowElementId = (documentId: string) => `page-tree-row-${documentId}`

const getContentManagerUrl = (documentId: string, locale: string) =>
  `/content-manager/collection-types/api::page.page/${documentId}?plugins[i18n][locale]=${locale}`

const PageTree = () => {
  const [pages, setPages] = useState<Page[]>([])
  const [locales, setLocales] = useState<Locale[]>([])
  const [locale, setLocale] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set())
  const [highlightedId, setHighlightedId] = useState<string>('')
  const [showUnpublished, setShowUnpublished] = useState(false)
  // From NEXT_PUBLIC_URL on the server
  const [frontendUrl, setFrontendUrl] = useState('')
  // Read when the pages are loaded, without making the loading depend on the highlighted page
  const highlightedIdRef = useRef(highlightedId)
  highlightedIdRef.current = highlightedId
  const { get } = useFetchClient()
  const { toggleNotification } = useNotification()
  // Admin base path (e.g. "/admin/"), needed for absolute Strapi links in the export
  const adminBasePath = useHref('/')

  const fetchPages = useCallback(
    async (requestedLocale?: string) => {
      setLoading(true)
      try {
        const params = new URLSearchParams(requestedLocale ? { locale: requestedLocale } : {})
        const { data } = await get(`/page-tree/pages?${params.toString()}`)
        const fetchedPages: Page[] = data?.pages ?? []

        // documentId is shared by all localizations, so the highlighted page stays highlighted if it exists in the locale
        const keptHighlightedId = fetchedPages.some(
          (page) => page.documentId === highlightedIdRef.current
        )
          ? highlightedIdRef.current
          : ''
        // Everything is collapsed by default, except the way to the highlighted page
        const collapsed = new Set(
          fetchedPages.flatMap((page) => (page.parentDocumentId ? [page.parentDocumentId] : []))
        )
        getAncestorIds(fetchedPages, keptHighlightedId).forEach((id) => collapsed.delete(id))

        setPages(fetchedPages)
        setLocales(data?.locales ?? [])
        setLocale(data?.locale ?? '')
        setFrontendUrl(data?.frontendUrl ?? '')
        setCollapsedIds(collapsed)
        setHighlightedId(keptHighlightedId)
      } catch (error: unknown) {
        toggleNotification({
          type: 'danger',
          message: `Nepodarilo sa načítať stránky: ${getErrorMessage(error)}. Skúste obnoviť stránku.`,
        })
      } finally {
        setLoading(false)
      }
    },
    [get, toggleNotification]
  )

  useEffect(() => {
    fetchPages()
  }, [fetchPages])

  const pagesById = useMemo(() => new Map(pages.map((page) => [page.documentId, page])), [pages])
  const fullTree = useMemo(() => buildTree(pages), [pages])
  const { tree, unreachable } = useMemo(
    () =>
      showUnpublished
        ? fullTree
        : {
            tree: filterPublished(fullTree.tree),
            unreachable: fullTree.unreachable.filter((node) => node.isPublished),
          },
    [fullTree, showUnpublished]
  )
  const flatTree = useMemo(() => flattenTree(tree), [tree])
  const shownCount = flatTree.length + unreachable.length
  // The highlighted page can be hidden when unpublished pages are not shown
  const shownHighlightedId =
    flatTree.some(({ node }) => node.documentId === highlightedId) ||
    unreachable.some((node) => node.documentId === highlightedId)
      ? highlightedId
      : ''
  const ancestorsById = useMemo(
    () => new Map(flatTree.map(({ node, ancestors }) => [node.documentId, ancestors])),
    [flatTree]
  )
  const parentIds = useMemo(
    () =>
      flatTree.filter(({ node }) => node.children.length > 0).map(({ node }) => node.documentId),
    [flatTree]
  )

  // Scroll to the highlighted page, also after the tree is reloaded in another locale
  useEffect(() => {
    if (!shownHighlightedId) return
    document
      .getElementById(getRowElementId(shownHighlightedId))
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [shownHighlightedId, tree])

  const handleSelectPage = (documentId: string) => {
    setHighlightedId(documentId)
    // Expand all ancestors so that the page is visible
    const ancestors = ancestorsById.get(documentId) ?? []
    if (ancestors.length > 0) {
      setCollapsedIds((previous) => {
        const next = new Set(previous)
        ancestors.forEach((id) => next.delete(id))
        return next
      })
    }
  }

  const toggleCollapsed = (documentId: string) => {
    setCollapsedIds((previous) => {
      const next = new Set(previous)
      if (next.has(documentId)) {
        next.delete(documentId)
      } else {
        next.add(documentId)
      }
      return next
    })
  }

  // Unpublished pages are not available on the frontend
  const getFrontendUrl = (node: PageNode) =>
    frontendUrl && node.isPublished && node.path ? `${frontendUrl}${node.path}` : null

  /**
   * All pages in the tree order (pages with a cycle in parent pages last) as rows, including the header row
   */
  const getTableRows = () => {
    const adminBaseUrl = getAdminBaseUrl(adminBasePath)
    const rows = [
      ...flatTree.map(({ node, ancestors }) => ({ node, level: String(ancestors.length + 1) })),
      ...unreachable.map((node) => ({ node, level: '' })),
    ]

    return [
      [
        'Názov',
        'Cesta',
        'Úroveň',
        'Nadradená stránka',
        'Publikovaná',
        'Odkaz do Strapi',
        'Odkaz na web',
      ],
      ...rows.map(({ node, level }) => [
        node.title,
        node.path ?? '',
        level,
        (node.parentDocumentId && pagesById.get(node.parentDocumentId)?.title) || '',
        node.isPublished ? 'Áno' : 'Nie',
        `${adminBaseUrl}${getContentManagerUrl(node.documentId, locale)}`,
        getFrontendUrl(node) ?? '',
      ]),
    ]
  }

  // Tab separated, so that it can be pasted into a spreadsheet
  const handleCopyTable = async () => {
    try {
      await navigator.clipboard.writeText(toDelimited(getTableRows(), '\t'))
      toggleNotification({ type: 'success', message: 'Tabuľka bola skopírovaná do schránky' })
    } catch {
      toggleNotification({ type: 'warning', message: 'Nepodarilo sa skopírovať do schránky' })
    }
  }

  const handleDownloadCsv = () => downloadCsv(getTableRows(), `strom-stranok-${locale}.csv`)

  /**
   * Row of the list: link icons in fixed columns first, then the indentation by depth, then the page
   */
  const renderRow = (node: PageNode, depth: number) => {
    const hasChildren = node.children.length > 0
    const isCollapsed = collapsedIds.has(node.documentId)
    const isHighlighted = node.documentId === shownHighlightedId
    const contentManagerUrl = getContentManagerUrl(node.documentId, locale)
    const frontendUrl = getFrontendUrl(node)
    const strapiLabel = `Upraviť v Strapi: ${contentManagerUrl}`
    const frontendLabel = `Otvoriť na webe: ${frontendUrl}`

    const handleRowClick = () => {
      // Selecting text (e.g. to copy the path) should not collapse the page
      if (window.getSelection()?.toString()) return
      toggleCollapsed(node.documentId)
    }

    return (
      <Flex
        id={getRowElementId(node.documentId)}
        className={[
          'page-tree-row',
          hasChildren && 'page-tree-row-collapsible',
          isHighlighted && 'page-tree-row-highlighted',
        ]
          .filter(Boolean)
          .join(' ')}
        background={isHighlighted ? 'primary100' : undefined}
        alignItems="stretch"
        onClick={hasChildren ? handleRowClick : undefined}
      >
        {/* The whole cell is clickable, only the square inside it is visible as a button */}
        <Link
          to={contentManagerUrl}
          className="page-tree-link-cell page-tree-link"
          aria-label={strapiLabel}
          title={strapiLabel}
          onClick={stopPropagation}
        >
          <span className="page-tree-link-icon">
            <Pencil aria-hidden />
          </span>
        </Link>
        {frontendUrl ? (
          <a
            href={frontendUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="page-tree-link-cell page-tree-link-cell-last page-tree-link"
            aria-label={frontendLabel}
            title={frontendLabel}
            onClick={stopPropagation}
          >
            <span className="page-tree-link-icon">
              <ExternalLink aria-hidden />
            </span>
          </a>
        ) : (
          <Box className="page-tree-link-cell page-tree-link-cell-last">
            <Typography variant="omega" textColor="neutral400">
              —
            </Typography>
          </Box>
        )}
        {Array.from({ length: depth }, (_, index) => (
          <Box key={index} className="page-tree-guide" />
        ))}
        <Flex className="page-tree-toggle-cell" alignItems="center">
          {hasChildren && (
            // No own click handler: the click bubbles to the row, which toggles the page. The button is kept for
            // keyboard users, Enter and Space on it fire a click too.
            <button
              type="button"
              className="page-tree-toggle"
              aria-label={isCollapsed ? 'Rozbaliť' : 'Zbaliť'}
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronRight aria-hidden /> : <ChevronDown aria-hidden />}
            </button>
          )}
        </Flex>
        <Flex
          className="page-tree-content"
          direction="column"
          alignItems="flex-start"
          justifyContent="center"
          paddingTop={1}
          paddingBottom={1}
          paddingRight={2}
          style={{ flex: 1, minWidth: 0 }}
        >
          <Flex gap={2} alignItems="center" wrap="wrap">
            <Typography
              className="page-tree-title"
              variant="omega"
              textColor="neutral800"
              fontWeight={isHighlighted || hasChildren ? 'bold' : 'semiBold'}
              style={{ fontSize: '15px' }}
            >
              {node.title}
            </Typography>
            {hasChildren && (
              <Typography variant="pi" textColor="neutral500">
                ({node.children.length})
              </Typography>
            )}
            {!node.isPublished && <Badge size="S">Nepublikovaná</Badge>}
          </Flex>
          <Typography
            variant="pi"
            textColor="neutral500"
            style={{ fontFamily: 'monospace', fontSize: '11px' }}
          >
            {node.path ?? '—'}
          </Typography>
        </Flex>
      </Flex>
    )
  }

  /**
   * Rows in the order they are displayed, children of collapsed pages are left out
   */
  const getVisibleRows = (nodes: PageNode[], depth = 0): { node: PageNode; depth: number }[] =>
    nodes.flatMap((node) => [
      { node, depth },
      ...(collapsedIds.has(node.documentId) ? [] : getVisibleRows(node.children, depth + 1)),
    ])

  const renderList = (rows: { node: PageNode; depth: number }[]) => (
    <>
      <Flex className="page-tree-header" alignItems="center">
        <Box className="page-tree-link-cell">
          <Typography variant="sigma" textColor="neutral600">
            Strapi
          </Typography>
        </Box>
        <Box className="page-tree-link-cell page-tree-link-cell-last">
          <Typography variant="sigma" textColor="neutral600">
            Web
          </Typography>
        </Box>
        {/* Aligned with the page titles, after the column of expand buttons */}
        <Box style={{ paddingLeft: '40px' }}>
          <Typography variant="sigma" textColor="neutral600">
            Stránka
          </Typography>
        </Box>
      </Flex>
      <ul className="page-tree-list">
        {rows.map(({ node, depth }) => (
          <li key={node.documentId}>{renderRow(node, depth)}</li>
        ))}
      </ul>
    </>
  )

  return (
    <>
      <style>
        {`
          .page-tree-list {
            list-style: none;
            margin: 0;
            padding: 0;
          }
          .page-tree-header {
            padding-bottom: 8px;
            border-bottom: 1px solid rgba(128, 128, 128, 0.35);
          }
          /* Fixed width, so that the link icons stay in one column regardless of the depth */
          .page-tree-link-cell {
            width: 56px;
            flex-shrink: 0;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .page-tree-link-cell-last {
            border-right: 1px solid rgba(128, 128, 128, 0.18);
          }
          /* The space is after the indentation, so that the indentation touches the divider of the link columns */
          .page-tree-toggle-cell {
            width: 32px;
            flex-shrink: 0;
            margin-left: 8px;
          }
          /* Plain button without a hover effect, the whole row reacts instead */
          .page-tree-toggle {
            width: 32px;
            height: 32px;
            padding: 0;
            border: none;
            border-radius: 4px;
            background: none;
            color: #666687;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .page-tree-toggle svg,
          .page-tree-toggle svg path {
            width: 16px;
            height: 16px;
            fill: currentColor;
          }
          .page-tree-toggle:focus-visible {
            outline: 2px solid #4945ff;
          }
          /* One per level of depth, a lighter gray than the dividers */
          .page-tree-guide {
            width: 28px;
            flex-shrink: 0;
            background-color: rgba(128, 128, 128, 0.08);
          }
          /* Divider between neighbouring rows, the first row has the header line above it */
          .page-tree-row {
            border-top: 1px solid rgba(128, 128, 128, 0.18);
            /*
             * Contains the absolutely positioned hidden labels of the buttons. Otherwise they are positioned relative
             * to the document, outside the scrolling content area of the admin, and add a second scrollbar.
             */
            position: relative;
          }
          .page-tree-list > li:first-child > .page-tree-row {
            border-top: none;
          }
          /* Only pages with children react to hover and clicks, a click collapses or expands them */
          .page-tree-row-collapsible {
            cursor: pointer;
          }
          /* Only when hovering the chevron or the title and path, not the link icons */
          .page-tree-row-collapsible .page-tree-toggle-cell:hover + .page-tree-content .page-tree-title,
          .page-tree-row-collapsible .page-tree-content:hover .page-tree-title {
            text-decoration: underline;
          }
          /* The link fills the whole cell (the clickable area), only the inner square is styled as a button */
          .page-tree-link {
            align-self: stretch;
            color: #666687;
            text-decoration: none;
            cursor: pointer;
          }
          .page-tree-link-icon {
            width: 32px;
            height: 32px;
            border-radius: 4px;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: background-color 0.15s, color 0.15s;
          }
          .page-tree-link-icon svg,
          .page-tree-link-icon svg path {
            width: 16px;
            height: 16px;
            fill: currentColor;
          }
          .page-tree-link:hover .page-tree-link-icon {
            background-color: rgba(73, 69, 255, 0.12);
            color: #4945ff;
          }
          .page-tree-link:focus-visible {
            outline: none;
          }
          .page-tree-link:focus-visible .page-tree-link-icon {
            box-shadow: 0 0 0 2px #4945ff;
          }
          /* Inset, so that the row does not change its size when highlighted */
          .page-tree-row-highlighted {
            box-shadow: inset 0 0 0 1px #7b79ff;
          }
        `}
      </style>
      <Box padding={8}>
        <Flex direction="column" alignItems="stretch" gap={4}>
          <Typography variant="alpha">Strom stránok</Typography>
          <Typography variant="omega" textColor="neutral600">
            Stránky usporiadané podľa nadradenej stránky. Ak chcete stránku presunúť, zmeňte jej
            nadradenú stránku v správcovi obsahu.
          </Typography>

          <Flex gap={4} alignItems="flex-end" style={{ maxWidth: '1000px' }}>
            {locales.length > 1 && (
              <Box style={{ width: '14rem' }}>
                <Typography variant="pi" fontWeight="semiBold">
                  Jazyk
                </Typography>
                <select
                  style={selectStyle}
                  value={locale}
                  onChange={(event) => fetchPages(event.target.value)}
                  disabled={loading}
                >
                  {locales.map(({ code, name }) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
              </Box>
            )}
            <Box style={{ flex: 1 }}>
              <Field.Root name="page">
                <Field.Label>Nájsť stránku</Field.Label>
                <Combobox
                  placeholder="Zadajte názov alebo cestu..."
                  value={shownHighlightedId}
                  onChange={(value) => handleSelectPage(value ?? '')}
                  onClear={() => setHighlightedId('')}
                  autocomplete={{ type: 'list', filter: 'contains' }}
                  // Native browser suggestions would cover the list of options
                  autoComplete="off"
                  noOptionsMessage={() => 'Žiadna stránka sa nenašla'}
                  disabled={loading}
                >
                  {[...flatTree.map(({ node }) => node), ...unreachable].map((node) => (
                    <ComboboxOption key={node.documentId} value={node.documentId}>
                      {`${node.title} – ${node.path ?? ''}`}
                    </ComboboxOption>
                  ))}
                </Combobox>
              </Field.Root>
            </Box>
            {/* Same height as the combobox input, so that the checkbox is centered next to it */}
            <Flex alignItems="center" style={{ height: '40px', flexShrink: 0 }}>
              <Checkbox
                checked={showUnpublished}
                onCheckedChange={(checked) => setShowUnpublished(checked === true)}
                disabled={loading}
              >
                Zobraziť nepublikované stránky
              </Checkbox>
            </Flex>
          </Flex>

          <Flex gap={2}>
            <Button
              variant="secondary"
              startIcon={<Duplicate />}
              onClick={handleCopyTable}
              disabled={loading || shownCount === 0}
            >
              Kopírovať celú tabuľku
            </Button>
            <Button
              variant="secondary"
              startIcon={<Download />}
              onClick={handleDownloadCsv}
              disabled={loading || shownCount === 0}
            >
              Stiahnuť CSV
            </Button>
          </Flex>

          <Flex justifyContent="space-between" alignItems="center" wrap="wrap" gap={4}>
            <Typography variant="omega" textColor="neutral600">
              {/* "Label: count", so that Slovak plural forms of the noun are not needed */}
              Počet stránok: {shownCount}, z toho na najvyššej úrovni: {tree.length}
              {shownCount < pages.length && ` (skryté nepublikované: ${pages.length - shownCount})`}
            </Typography>
            <Flex gap={2}>
              <Button
                variant="tertiary"
                size="S"
                onClick={() => setCollapsedIds(new Set())}
                disabled={loading || collapsedIds.size === 0}
              >
                Rozbaliť všetko
              </Button>
              <Button
                variant="tertiary"
                size="S"
                onClick={() => setCollapsedIds(new Set(parentIds))}
                disabled={loading || parentIds.length === 0}
              >
                Zbaliť všetko
              </Button>
            </Flex>
          </Flex>

          {loading ? (
            <Flex justifyContent="center" padding={8}>
              <Loader>Načítavajú sa stránky...</Loader>
            </Flex>
          ) : (
            <Flex direction="column" alignItems="stretch" gap={6}>
              <Box background="neutral0" padding={4} hasRadius shadow="tableShadow">
                {tree.length > 0 ? (
                  renderList(getVisibleRows(tree))
                ) : (
                  <Typography variant="omega" textColor="neutral600">
                    V tomto jazyku nie sú žiadne stránky.
                  </Typography>
                )}
              </Box>

              {unreachable.length > 0 && (
                <Flex direction="column" alignItems="stretch" gap={2}>
                  <Typography variant="delta">Stránky s cyklom v nadradených stránkach</Typography>
                  <Typography variant="omega" textColor="neutral600">
                    Tieto stránky nie sú v strome, pretože reťazec ich nadradených stránok vedie
                    späť k tej istej stránke. Opravte ich nadradenú stránku v správcovi obsahu.
                  </Typography>
                  <Box background="neutral0" padding={4} hasRadius shadow="tableShadow">
                    {renderList(unreachable.map((node) => ({ node, depth: 0 })))}
                  </Box>
                </Flex>
              )}
            </Flex>
          )}
        </Flex>
      </Box>
    </>
  )
}

export default PageTree
