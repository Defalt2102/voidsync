/** The companion is written for Chrome. Firefox runs the same files with a slightly different manifest. */
export function forFirefox(m: any) {
  const { key: _key, minimum_chrome_version: _version, ...rest } = m
  return {
    ...rest,
    background: { scripts: [m.background.service_worker] },
    browser_specific_settings: { gecko: { id: 'companion@voidsync', strict_min_version: '128.0', data_collection_permissions: { required: ['none'] } } },
  }
}
