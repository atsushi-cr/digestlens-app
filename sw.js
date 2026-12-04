// オフラインでも開けるようにするための Service Worker。
// 方針: 画面(HTML)はネット優先・だめなら保存分、その他のファイルは保存分優先。
// 文章の中身はここを通らない(要約はすべて画面内で計算する)。
const CACHE = 'digestlens-v2'
const SCOPE = new URL(self.registration.scope)
const SHELL = SCOPE.href // 例: https://example.com/ または .../digestlens/

// 初回インストール時: 画面と、画面が読み込むファイル(/assets/...)をまとめて保存
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const res = await fetch(SHELL, { cache: 'no-store' })
      await cache.put(SHELL, res.clone())
      const html = await res.text()
      const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((m) => new URL(m[1], SHELL))
        .filter((u) => u.origin === SCOPE.origin)
        .map((u) => u.href)
      await cache.addAll([...new Set(urls)])
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key !== CACHE) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET' || new URL(req.url).origin !== SCOPE.origin) return

  if (req.mode === 'navigate') {
    // 画面: 最新を取りに行き、オフラインなら保存分を出す
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE)
        try {
          const res = await fetch(req)
          if (res.ok) await cache.put(SHELL, res.clone())
          return res
        } catch {
          return (await cache.match(SHELL, { ignoreVary: true })) ?? Response.error()
        }
      })(),
    )
    return
  }

  // その他(JS・CSS・アイコン): 保存分があればそれ、無ければ取得して保存
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      // ignoreVary: サーバーが Vary: Origin を付けると、<script crossorigin> の取得と
      // install 時の取得が別物扱いになり保存分が使われないため
      const hit = await cache.match(req, { ignoreVary: true })
      if (hit) return hit
      const res = await fetch(req)
      if (res.ok) await cache.put(req, res.clone())
      return res
    })(),
  )
})
