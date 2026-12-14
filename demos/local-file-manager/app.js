(() => {
  const rows = [...document.querySelectorAll('#file-rows tr')]
  const filters = [...document.querySelectorAll('[data-filter]')]
  const search = document.querySelector('#search')
  const dialog = document.querySelector('#confirm-dialog')
  const dialogFiles = document.querySelector('#dialog-files')
  const live = document.querySelector('#demo-live')
  const count = document.querySelector('#visible-count')
  const empty = document.querySelector('#empty-state')
  const pendingCount = document.querySelector('#quarantine-count')
  const savedSize = document.querySelector('#saved-size')
  const reviewButton = document.querySelector('#review-button')
  const undoButton = document.querySelector('#undo-button')
  const langToggle = document.querySelector('[data-language-toggle]')
  let filter = 'all'
  let language = 'zh'
  let quarantined = new Set()
  let lastBatch = []

  const labels = {
    zh: {
      allCount: n => `显示 ${n} 项样例`,
      noResults: '没有匹配的文件。',
      preview: '预览隔离清单 →',
      done: '本组样例已经完成隔离。可按需撤销。',
      moved: n => `已将 ${n} 个样例副本标记为隔离。真实文件未改变。`,
      restored: '已还原本次演示状态。',
      emptyBatch: '没有待隔离的副本。',
      keeper: '保留',
      quarantined: '已隔离',
      csv: '样例路径',
    },
    en: {
      allCount: n => `Showing ${n} sample files`,
      noResults: 'No files match this search.',
      preview: 'Review quarantine list →',
      done: 'This sample set has been quarantined. You can undo the demo action.',
      moved: n => `${n} sample copies marked as quarantined. Real files were untouched.`,
      restored: 'The sample state has been restored.',
      emptyBatch: 'There are no sample copies to quarantine.',
      keeper: 'Keep',
      quarantined: 'Quarantined',
      csv: 'Sample path',
    },
  }

  const escapeCsv = value => `"${String(value).replaceAll('"', '""')}"`
  const formatBytes = bytes => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`
    return `${bytes} B`
  }
  const groupKeeper = group => document.querySelector(`input[name="keeper-${group}"]:checked`)?.value
  const pendingRows = () => rows.filter(row => {
    if (row.dataset.kind !== 'duplicate' || quarantined.has(row.dataset.id)) return false
    return row.dataset.id !== groupKeeper(row.dataset.group)
  })

  function render() {
    const query = search.value.trim().toLocaleLowerCase()
    let shown = 0
    rows.forEach(row => {
      const matchesFilter = filter === 'all' || row.dataset.kind === filter
      const matchesSearch = !query || row.querySelector('.file-info').textContent.toLocaleLowerCase().includes(query)
      row.hidden = !(matchesFilter && matchesSearch)
      if (!row.hidden) shown += 1
      const quarantinedRow = quarantined.has(row.dataset.id)
      row.classList.toggle('is-quarantined', quarantinedRow)
      const choice = row.querySelector('.keeper-choice')
      if (!choice) return
      const input = choice.querySelector('input')
      input.disabled = quarantined.size > 0
      input.setAttribute('aria-label', labels[language].keeper + ' ' + row.querySelector('small').textContent)
      choice.hidden = quarantinedRow
      let badge = row.querySelector('.quarantine-badge')
      if (quarantinedRow) {
        if (!badge) {
          badge = document.createElement('span')
          badge.className = 'quarantine-badge'
          row.lastElementChild.append(badge)
        }
        badge.textContent = labels[language].quarantined
      } else badge?.remove()
    })
    count.textContent = labels[language].allCount(shown)
    empty.hidden = shown !== 0
    pendingCount.textContent = pendingRows().length
    savedSize.textContent = formatBytes(pendingRows().reduce((sum, row) => sum + Number(row.dataset.id === '1' || row.dataset.id === '2' ? 2.4 * 1024 * 1024 : 126 * 1024), 0))
    reviewButton.disabled = pendingRows().length === 0
    reviewButton.textContent = reviewButton.disabled ? labels[language].done : labels[language].preview
    reviewButton.classList.toggle('is-complete', reviewButton.disabled)
    undoButton.hidden = quarantined.size === 0
  }

  function setLanguage(next) {
    language = next
    live.textContent = ''
    document.title = next === 'en' ? 'Duplicate file review · Hang Gu' : '本地文件管理器演示 · 顾航'
    document.querySelector('.dialog-close').setAttribute('aria-label', next === 'en' ? 'Close' : '关闭')
    document.querySelectorAll('[data-en-aria]').forEach(el => el.setAttribute('aria-label', el.dataset[next+'Aria']))
    document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN'
    document.querySelectorAll('[data-zh][data-en]').forEach(element => {
      element.textContent = element.dataset[next]
    })
    document.querySelectorAll('[data-zh-placeholder][data-en-placeholder]').forEach(element => {
      element.placeholder = element.dataset[`${next}Placeholder`]
    })
    langToggle.textContent = next === 'en' ? '中文' : 'EN'
    langToggle.setAttribute('aria-label', next === 'en' ? '切换到中文' : 'Switch language')
    document.querySelector('#empty-state').textContent = labels[next].noResults
    render()
  }

  function openReview() {
    const candidates = pendingRows()
    if (!candidates.length) return
    dialogFiles.replaceChildren(...candidates.map(row => {
      const item = document.createElement('li')
      const title = document.createElement('strong')
      const location = document.createElement('small')
      title.textContent = row.querySelector('.file-info strong').textContent
      location.textContent = row.querySelector('.file-info small').textContent
      item.append(title, location)
      return item
    }))
    dialog.returnValue = 'cancel'
    if (typeof dialog.showModal === 'function') dialog.showModal()
    else dialog.setAttribute('open', '')
  }

  filters.forEach(button => button.addEventListener('click', () => {
    filter = button.dataset.filter
    filters.forEach(tab => {
      const active = tab === button
      tab.classList.toggle('is-active', active)
      tab.setAttribute('aria-pressed', String(active))
    })
    render()
  }))

  search.addEventListener('input', render)
  document.querySelector('#file-rows').addEventListener('change', event => {
    if (event.target.matches('input[type="radio"]')) render()
  })

  reviewButton.addEventListener('click', openReview)
  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'confirm') return
    lastBatch = pendingRows().map(row => row.dataset.id)
    lastBatch.forEach(id => quarantined.add(id))
    live.textContent = labels[language].moved(lastBatch.length)
    render()
    undoButton.focus()
  })

  undoButton.addEventListener('click', () => {
    lastBatch.forEach(id => quarantined.delete(id))
    lastBatch = []
    live.textContent = labels[language].restored
    render()
    reviewButton.focus()
  })

  document.querySelector('#export-csv').addEventListener('click', () => {
    const tableRows = rows.map(row => {
      const cells = row.querySelectorAll('td')
      return [cells[0].querySelector('.file-info strong').textContent,
        cells[0].querySelector('.file-info small').textContent,
        cells[1].textContent.trim(),
        cells[2].textContent.trim(),
        row.dataset.kind === 'duplicate' ? 'duplicate' : 'unique']
    })
    const csv = [['File', labels[language].csv, 'Size', 'SHA-256 sample', 'Type'], ...tableRows]
      .map(line => line.map(escapeCsv).join(',')).join('\r\n')
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'sample-file-inventory.csv'
    link.click()
    URL.revokeObjectURL(link.href)
    live.textContent = language === 'en' ? 'Sample CSV exported.' : '已导出虚构样例 CSV。'
  })

  langToggle.addEventListener('click', () => setLanguage(language === 'zh' ? 'en' : 'zh'))
  let preferred
  try { preferred = localStorage.getItem('hang-gu-language') } catch {}
  setLanguage(['zh','en'].includes(preferred) ? preferred : (navigator.language.startsWith('zh') ? 'zh' : 'en'))
})()
