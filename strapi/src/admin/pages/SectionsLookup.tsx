import { useEffect, useRef, useState } from 'react'
import {
  Box,
  Button,
  Combobox,
  ComboboxOption,
  Field,
  Flex,
  IconButton,
  Modal,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Typography,
} from '@strapi/design-system'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Duplicate,
  ExternalLink,
  Eye,
  Link as LinkIcon,
} from '@strapi/icons'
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
 * Lists all entries that use a given component in any of their dynamic zones.
 * Backend is in src/sections-lookup.
 */

type Entry = {
  documentId: string
  contentType: string
  contentTypeDisplayName: string
  isLocalized: boolean
  kind: 'collectionType' | 'singleType'
  field: string
  title: string
  locale: string | null
  frontendPath: string | null
  componentData: string
}

type Component = {
  uid: string
  category: string
  displayName: string
  usages: { contentType: string; contentTypeDisplayName: string; field: string }[]
}

const getContentManagerUrl = (entry: Entry) => {
  const base =
    entry.kind === 'singleType'
      ? `/content-manager/single-types/${entry.contentType}`
      : `/content-manager/collection-types/${entry.contentType}/${entry.documentId}`

  return entry.isLocalized && entry.locale ? `${base}?plugins[i18n][locale]=${entry.locale}` : base
}

type EntryDetailModalProps = {
  entry: Entry | null
  frontendUrl: string | null
  onClose: () => void
  onCopyData: (data: string) => void
}

const EntryDetailModal = ({ entry, frontendUrl, onClose, onCopyData }: EntryDetailModalProps) => {
  if (!entry) return null

  const contentManagerUrl = getContentManagerUrl(entry)
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: 'Typ obsahu', value: `${entry.contentTypeDisplayName} (${entry.contentType})` },
    { label: 'Pole', value: entry.field },
    { label: 'Jazyk', value: entry.locale ?? '—' },
    { label: 'ID dokumentu', value: entry.documentId },
    {
      label: 'Strapi',
      value: (
        <Link to={contentManagerUrl} onClick={onClose}>
          {contentManagerUrl}
        </Link>
      ),
    },
    {
      label: 'Web',
      value: frontendUrl ? (
        <a href={frontendUrl} target="_blank" rel="noopener noreferrer">
          {frontendUrl}
        </a>
      ) : (
        '—'
      ),
    },
  ]

  return (
    <Modal.Root open onOpenChange={(open) => !open && onClose()}>
      <Modal.Content>
        <Modal.Header>
          <Modal.Title>{entry.title}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Flex direction="column" alignItems="stretch" gap={4}>
            <Flex direction="column" alignItems="stretch" gap={2}>
              {rows.map(({ label, value }) => (
                <Flex key={label} gap={4} alignItems="baseline">
                  <Box style={{ width: '110px', flexShrink: 0 }}>
                    <Typography variant="pi" fontWeight="semiBold" textColor="neutral600">
                      {label}
                    </Typography>
                  </Box>
                  <Typography variant="omega" style={{ wordBreak: 'break-all' }}>
                    {value}
                  </Typography>
                </Flex>
              ))}
            </Flex>
            <Flex direction="column" alignItems="stretch" gap={2}>
              <Typography variant="pi" fontWeight="semiBold" textColor="neutral600">
                Dáta komponentu
              </Typography>
              <Box background="neutral100" padding={3} hasRadius>
                <pre
                  style={{
                    margin: 0,
                    fontFamily: 'monospace',
                    fontSize: '12px',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {entry.componentData}
                </pre>
              </Box>
            </Flex>
          </Flex>
        </Modal.Body>
        <Modal.Footer>
          <Modal.Close>
            <Button variant="tertiary">Zavrieť</Button>
          </Modal.Close>
          <Button
            variant="secondary"
            startIcon={<Duplicate />}
            onClick={() => onCopyData(entry.componentData)}
          >
            Kopírovať dáta komponentu
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  )
}

const SectionsLookup = () => {
  const [components, setComponents] = useState<Component[]>([])
  const [locales, setLocales] = useState<Locale[]>([])
  const [selectedComponent, setSelectedComponent] = useState<string>('')
  const [locale, setLocale] = useState<string>('')
  // All entries of the selected component, the table is paginated and exported from them without further requests
  const [allEntries, setAllEntries] = useState<Entry[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [loading, setLoading] = useState(false)
  const [detailEntry, setDetailEntry] = useState<Entry | null>(null)
  // From NEXT_PUBLIC_URL on the server
  const [frontendUrl, setFrontendUrl] = useState('')
  // Only the response of the latest request is used, in case the component or locale changes before it arrives
  const latestRequestId = useRef(0)
  const { get } = useFetchClient()
  const { toggleNotification } = useNotification()
  // Admin base path (e.g. "/admin/"), needed for absolute Strapi links in the export
  const adminBasePath = useHref('/')

  useEffect(() => {
    const fetchComponents = async () => {
      try {
        const { data } = await get('/sections-lookup/components')
        setComponents(data?.components ?? [])
        setLocales(data?.locales ?? [])
        setLocale(data?.defaultLocale ?? '')
        setFrontendUrl(data?.frontendUrl ?? '')
      } catch (error: unknown) {
        toggleNotification({
          type: 'warning',
          message: `Nepodarilo sa načítať komponenty: ${getErrorMessage(error)}. Skúste obnoviť stránku.`,
        })
      }
    }
    fetchComponents()
  }, [get, toggleNotification])

  const fetchEntries = async (component: string, selectedLocale: string) => {
    latestRequestId.current += 1
    const requestId = latestRequestId.current

    setAllEntries([])
    setPage(1)
    if (!component) {
      setLoading(false)
      return
    }

    setLoading(true)
    try {
      const params = new URLSearchParams({ component, locale: selectedLocale })
      const { data } = await get(`/sections-lookup/entries?${params.toString()}`)
      if (requestId === latestRequestId.current) {
        setAllEntries(data?.entries ?? [])
      }
    } catch (error: unknown) {
      if (requestId === latestRequestId.current) {
        toggleNotification({
          type: 'danger',
          message: `Nepodarilo sa načítať záznamy: ${getErrorMessage(error)}`,
        })
      }
    } finally {
      if (requestId === latestRequestId.current) {
        setLoading(false)
      }
    }
  }

  const handleComponentChange = (component: string) => {
    setSelectedComponent(component)
    fetchEntries(component, locale)
  }

  const handleLocaleChange = (newLocale: string) => {
    setLocale(newLocale)
    fetchEntries(selectedComponent, newLocale)
  }

  const handlePageSizeChange = (newPageSize: number) => {
    setPageSize(newPageSize)
    setPage(1)
  }

  const total = allEntries.length
  const pageCount = Math.ceil(total / pageSize)
  const entries = allEntries.slice((page - 1) * pageSize, page * pageSize)

  const copyToClipboard = async (text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toggleNotification({ type: 'success', message: successMessage })
    } catch {
      toggleNotification({ type: 'warning', message: 'Nepodarilo sa skopírovať do schránky' })
    }
  }

  const getFrontendUrl = (entry: Entry) =>
    frontendUrl && entry.frontendPath ? `${frontendUrl}${entry.frontendPath}` : null

  /**
   * All results (every page of the table) as rows, including the header row
   */
  const getAllRows = () => {
    const adminBaseUrl = getAdminBaseUrl(adminBasePath)

    return [
      ['Názov', 'Typ obsahu', 'Pole', 'Jazyk', 'Odkaz do Strapi', 'Odkaz na web', 'Dáta'],
      ...allEntries.map((entry) => [
        entry.title,
        entry.contentTypeDisplayName,
        entry.field,
        entry.locale ?? '',
        `${adminBaseUrl}${getContentManagerUrl(entry)}`,
        getFrontendUrl(entry) ?? '',
        entry.componentData,
      ]),
    ]
  }

  // Tab separated, so that it can be pasted into a spreadsheet
  const handleCopyTable = () =>
    copyToClipboard(toDelimited(getAllRows(), '\t'), 'Tabuľka bola skopírovaná do schránky')

  const handleDownloadCsv = () =>
    downloadCsv(getAllRows(), `vyhladavanie-v-sekciach-${selectedComponent}-${locale}.csv`)

  const selectedComponentInfo = components.find((component) => component.uid === selectedComponent)

  return (
    <>
      <style>
        {`
          .pages-results-container table {
            font-size: 14px;
          }
          .pages-results-container td {
            padding: 6px 8px;
          }
          .pages-results-container th {
            padding: 8px 12px;
          }
        `}
      </style>
      <Box padding={8}>
        <Flex direction="column" alignItems="stretch" gap={4}>
          <Typography variant="alpha">Vyhľadávanie v sekciách</Typography>
          <Flex direction="column" alignItems="flex-start" gap={1}>
            <Typography variant="omega" textColor="neutral600">
              Nájdite všetky stránky, ktoré používajú zvolený komponent v niektorej zo svojich
              dynamických zón (hlavička, sekcie, bočný panel).
            </Typography>
            <Typography variant="omega" textColor="neutral600">
              Prehľadávajú sa koncepty. Ak vyhľadávanie nefunguje, skúste obnoviť stránku.
            </Typography>
          </Flex>
          <Flex direction="column" alignItems="stretch" gap={6}>
            <Flex direction="column" alignItems="stretch" gap={2} style={{ maxWidth: '800px' }}>
              <Flex gap={3} alignItems="flex-end">
                {locales.length > 1 && (
                  <Box style={{ width: '14rem' }}>
                    <Typography variant="pi" fontWeight="semiBold">
                      Jazyk
                    </Typography>
                    <select
                      style={selectStyle}
                      value={locale}
                      onChange={(event) => handleLocaleChange(event.target.value)}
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
                  <Field.Root name="component">
                    <Field.Label>Komponent</Field.Label>
                    <Combobox
                      placeholder="Začnite písať názov komponentu..."
                      value={selectedComponent}
                      onChange={(value) => handleComponentChange(value ?? '')}
                      onClear={() => handleComponentChange('')}
                      autocomplete={{ type: 'list', filter: 'contains' }}
                      // Native browser suggestions would cover the list of options
                      autoComplete="off"
                      noOptionsMessage={() => 'Žiadny komponent sa nenašiel'}
                      disabled={loading}
                    >
                      {components.map((component) => (
                        <ComboboxOption key={component.uid} value={component.uid}>
                          {`${component.displayName} (${component.uid})`}
                        </ComboboxOption>
                      ))}
                    </Combobox>
                  </Field.Root>
                </Box>
              </Flex>

              {selectedComponentInfo && (
                <Typography variant="omega" textColor="neutral600">
                  Povolený v:{' '}
                  {selectedComponentInfo.usages
                    .map((usage) => `${usage.contentTypeDisplayName} › ${usage.field}`)
                    .join(', ')}
                </Typography>
              )}
            </Flex>

            <Box className="pages-results-container">
              <Flex gap={2} marginBottom={4}>
                <Button
                  variant="secondary"
                  startIcon={<Duplicate />}
                  onClick={handleCopyTable}
                  disabled={total === 0 || loading}
                >
                  Kopírovať celú tabuľku
                </Button>
                <Button
                  variant="secondary"
                  startIcon={<Download />}
                  onClick={handleDownloadCsv}
                  disabled={total === 0 || loading}
                >
                  Stiahnuť CSV
                </Button>
              </Flex>
              <Flex
                justifyContent="space-between"
                alignItems="baseline"
                wrap="wrap"
                gap={4}
                marginBottom={2}
              >
                <Typography variant="omega" textColor="neutral600">
                  Zobrazené {Math.min((page - 1) * pageSize + 1, total)} –{' '}
                  {Math.min(page * pageSize, total)} z {total}
                </Typography>
                <Flex gap={4} alignItems="center">
                  <Flex gap={1} alignItems="center">
                    <Typography variant="omega" textColor="neutral600">
                      Záznamov na stranu:
                    </Typography>
                    <select
                      style={{ ...selectStyle, width: 'auto', padding: '4px 8px' }}
                      value={pageSize}
                      onChange={(event) => handlePageSizeChange(Number(event.target.value))}
                      disabled={loading}
                    >
                      {[10, 50, 100, 500].map((size) => (
                        <option key={size} value={size}>
                          {size}
                        </option>
                      ))}
                    </select>
                  </Flex>
                  <Flex gap={2} alignItems="center">
                    <IconButton
                      onClick={() => setPage(page - 1)}
                      disabled={page <= 1 || loading}
                      label="Predchádzajúca strana"
                    >
                      <ChevronLeft />
                    </IconButton>
                    <Typography variant="omega">
                      Strana {pageCount === 0 ? 0 : page} z {pageCount}
                    </Typography>
                    <IconButton
                      onClick={() => setPage(page + 1)}
                      disabled={page >= pageCount || loading}
                      label="Nasledujúca strana"
                    >
                      <ChevronRight />
                    </IconButton>
                  </Flex>
                </Flex>
              </Flex>
              <Table colCount={5} rowCount={entries.length} style={{ marginBottom: '12px' }}>
                <Thead>
                  <Tr>
                    <Th>
                      <Typography variant="sigma">Názov</Typography>
                    </Th>
                    <Th style={{ width: '200px' }}>
                      <Typography variant="sigma">Kde</Typography>
                    </Th>
                    <Th style={{ width: '70px' }}>
                      <Typography variant="sigma">Strapi</Typography>
                    </Th>
                    <Th style={{ width: '80px' }}>
                      <Typography variant="sigma">Web</Typography>
                    </Th>
                    <Th style={{ width: '70px' }}>
                      <Typography variant="sigma">Detail</Typography>
                    </Th>
                  </Tr>
                </Thead>
                <Tbody>
                  {entries.map((entry) => {
                    const contentManagerUrl = getContentManagerUrl(entry)
                    const frontendUrl = getFrontendUrl(entry)

                    return (
                      <Tr key={`${entry.contentType}-${entry.documentId}-${entry.field}`}>
                        <Td style={{ whiteSpace: 'normal' }}>
                          <Typography variant="omega">{entry.title}</Typography>
                        </Td>
                        <Td>
                          <Typography variant="omega" textColor="neutral600">
                            {entry.contentTypeDisplayName} › {entry.field}
                          </Typography>
                        </Td>
                        <Td>
                          <IconButton
                            tag={Link}
                            to={contentManagerUrl}
                            label={`Upraviť v Strapi: ${contentManagerUrl}`}
                            variant="ghost"
                          >
                            <LinkIcon />
                          </IconButton>
                        </Td>
                        <Td>
                          {frontendUrl ? (
                            <IconButton
                              tag="a"
                              href={frontendUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              label={`Otvoriť na webe: ${frontendUrl}`}
                              variant="ghost"
                            >
                              <ExternalLink />
                            </IconButton>
                          ) : (
                            <Typography variant="omega" textColor="neutral500">
                              —
                            </Typography>
                          )}
                        </Td>
                        <Td>
                          <IconButton
                            onClick={() => setDetailEntry(entry)}
                            label="Zobraziť detail"
                            variant="ghost"
                          >
                            <Eye />
                          </IconButton>
                        </Td>
                      </Tr>
                    )
                  })}
                </Tbody>
              </Table>
            </Box>
            <EntryDetailModal
              entry={detailEntry}
              frontendUrl={detailEntry ? getFrontendUrl(detailEntry) : null}
              onClose={() => setDetailEntry(null)}
              onCopyData={(data) =>
                copyToClipboard(data, 'Dáta komponentu boli skopírované do schránky')
              }
            />
          </Flex>
        </Flex>
      </Box>
    </>
  )
}

export default SectionsLookup
