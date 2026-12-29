import { useEffect, useRef, useState } from 'react'
import { Check, ChevronRight, MapPin, MapPinned, Search } from 'lucide-react'
import { Place, blankPlace, monthDay } from './domain'
import { currentRoute, distance, hasPoint } from './engine'
import { OriginSheet, PlacePicker, kmLabel } from './places'
import { geocode, errText } from './platform'
import { Page, Row, Spinner, SelectRow, mix, useApp, PagedRows } from './ui'

type Hit = { candidates: Place[]; error?: string }
// A match is attached only to the exact address the user approved for this date.
// Keeping the source address stable preserves quote groups and re-import handling.
function DistancePicker({ addresses, date }: { addresses: string[]; date: string }) {
  const { s, set, push, pop, toast } = useApp(),
    p = s.prefs
  const [included, include] = useState<string[]>([])
  const [hits, changeHits] = useState(new Map<string, Hit>())
  const [chosen, choose] = useState(new Map<string, Place>())
  const [progress, update] = useState('')
  const active = useRef(true)
  useEffect(
    () => () => {
      active.current = false
    },
    []
  )
  const select = (address: string, v?: Place) => {
    choose((old) => {
      const next = new Map(old)
      if (v) next.set(address, v)
      else next.delete(address)
      return next
    })
    include((list) => list.filter((a) => a !== address))
  }
  const search = async () => {
    if (progress || !included.length) return
    const remaining = [...included]
    for (const [i, address] of remaining.entries()) {
      if (!active.current) return
      update('正在查找 ' + (i + 1) + ' / ' + remaining.length)
      let hit: Hit
      try {
        const candidates = await geocode(address, p)
        hit = candidates.length ? { candidates } : { candidates, error: '没有找到匹配地点，可手动定位。' }
      } catch (e) {
        hit = { candidates: [], error: errText(e) }
      }
      if (!active.current) return
      changeHits((prev) => new Map(prev).set(address, hit))
      include((list) => list.filter((a) => a !== address))
    }
    update('')
  }
  const manual = (address: string) =>
    push(
      <PlacePicker
        place={chosen.get(address) || blankPlace(address)}
        onSave={(v) => {
          if (!hasPoint(v)) {
            toast('未选择坐标，仍保留招聘原地址')
            return
          }
          select(address, v)
        }}
      />
    )
  const save = () => {
    set((old) => ({
      ...old,
      jobs: old.jobs.map((j) => {
        const pin = chosen.get(j.place.address)
        if (j.day !== date || !pin || j.category === '线上兼职' || hasPoint(j.place)) return j
        const place = { ...pin, address: j.place.address }
        const route = j.route?.source === '手动填写' ? { ...j.route, km: undefined } : undefined
        return { ...j, place, route }
      }),
    }))
    pop()
    toast(hasPoint(p.origin) ? '已按确认的坐标更新直线距离' : '已保存工作地点，请选择出发点坐标')
  }
  return (
    <Page
      title="核对工作地点"
      footer={
        <>
          <button className="btn outline" disabled={!!progress || !included.length} onClick={search}>
            {progress ? (
              <>
                <Spinner />
                {progress}
              </>
            ) : (
              <>查找 {included.length} 个地址</>
            )}
          </button>
          <button className="btn primary" disabled={!!progress || !chosen.size} onClick={save}>
            保存 {chosen.size} 个地点
          </button>
        </>
      }
    >
      <div className="card rows">
        <Row
          icon={<MapPin />}
          label="从哪里出发"
          value={p.origin.name || '选择出发点'}
          click={() => push(<OriginSheet />)}
        />
        {!hasPoint(p.origin) && (
          <p className="fine">选好出发点坐标后，即可计算直线距离。也可以先保存工作地点。</p>
        )}
      </div>
      <div className="stack">
        <div className="between">
          <h3>
            {monthDay(date)} · {addresses.length} 个地址
          </h3>
          <button
            className="text-btn"
            disabled={!!progress}
            onClick={() =>
              include(included.length ? [] : addresses.filter((x) => !chosen.has(x)).slice(0, 10))
            }
          >
            {included.length ? '取消选择' : addresses.length > 10 ? '选前 10 个' : '全选'}
          </button>
        </div>
        <small className="fine">
          点「查找」只将城市和勾选的地址交给{p.mapOn ? '高德地图' : '手机系统地址服务'}
          。请先核对文字，结果需自己选定。相同地址会一起更新。
        </small>
      </div>
      <PagedRows items={addresses}>
        {(address) => {
          const hit = hits.get(address),
            selected = chosen.get(address)
          return (
            <div className="card stack" key={address}>
              <div className="between">
                <button
                  className="flex-start grow"
                  disabled={!!progress || !!selected}
                  aria-pressed={included.includes(address)}
                  onClick={() => {
                    if (included.length >= 10 && !included.includes(address))
                      return toast('每次最多查找 10 个地址')
                    include(mix(included, address))
                  }}
                >
                  <span className={'check ' + (selected || included.includes(address) ? 'chosen' : '')}>
                    {(selected || included.includes(address)) && <Check size={15} />}
                  </span>
                  <b>{address}</b>
                </button>
                {selected ? (
                  <button className="text-btn shrink" onClick={() => select(address)}>
                    重选
                  </button>
                ) : (
                  <button className="text-btn shrink" disabled={!!progress} onClick={() => manual(address)}>
                    <Search size={15} />
                    手动定位
                  </button>
                )}
              </div>
              {selected ? (
                <div className="soft mint">
                  <b>{selected.name}</b>
                  {selected.address !== selected.name && <p>{selected.address}</p>}
                  <small>
                    {hasPoint(p.origin) ? '直线 ' + kmLabel(distance(p.origin, selected)) : '已选坐标'}
                  </small>
                </div>
              ) : hit?.error ? (
                <small className="fine">{hit.error}</small>
              ) : (
                hit?.candidates.map((pin, index) => (
                  <SelectRow
                    key={index}
                    label={pin.name + (hasPoint(p.origin) ? ' · ' + kmLabel(distance(p.origin, pin)) : '')}
                    sub={pin.address}
                    active={false}
                    onClick={() => select(address, pin)}
                  />
                ))
              )}
            </div>
          )
        }}
      </PagedRows>
    </Page>
  )
}
export function DistanceBar() {
  const { s, push, day, demo } = useApp()
  if (demo) return null
  const missing = s.jobs.filter(
    (j) => j.day === day && currentRoute(j, s.prefs).km == null && j.category !== '线上兼职'
  )
  if (!missing.length) return null
  const addresses = [...new Set(missing.filter((j) => !hasPoint(j.place)).map((j) => j.place.address))]
  return (
    <button
      className="pending-link addresses"
      onClick={() =>
        push(addresses.length ? <DistancePicker addresses={addresses} date={day} /> : <OriginSheet />)
      }
    >
      <MapPinned size={18} />
      <span>{addresses.length ? addresses.length + ' 个工作地点待定位' : '还需要出发点坐标'}</span>
      <small>{addresses.length ? '核对距离' : '设置出发点'}</small>
      <ChevronRight size={16} />
    </button>
  )
}
