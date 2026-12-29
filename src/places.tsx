import { useState } from 'react'
import {
  MapPin,
  School,
  LocateFixed,
  Search,
  Bus,
  MapPinned,
  RouteIcon,
  ArrowRight,
  ArrowLeft,
  Route as Footprints,
  Bike,
} from 'lucide-react'
import { Input, Sheet, Note, Options, Row, Spinner, Multi, SelectRow, useApp, useTask } from './ui'
import { Job, Place, Prefs, Route, Mode, blankPlace, duration, money, num, relative } from './domain'
import { currentRoute, distance, hasPoint, quote } from './engine'
import { geocode, locate, openMap, planRoute } from './platform'

const campuses = ['屏峰校区', '朝晖校区', '莫干山校区']
const art = ['中国美术学院象山校区', '中国美术学院南山校区', '中国美术学院良渚校区']
export function kmLabel(km?: number) {
  return km == null
    ? '距离待补充'
    : km === 0
      ? '0 km'
      : km < 1
        ? Math.max(1, Math.round(km * 1000)) + ' m'
        : Number(km.toFixed(1)) + ' km'
}
export function ModeIcon({ mode }: { mode: Mode }) {
  return mode === '步行' ? <Footprints /> : mode === '骑行' ? <Bike /> : <Bus />
}
export function PlacePicker({
  place,
  onSave,
  origin = false,
  source,
}: {
  place: Place
  onSave: (pl: Place) => void
  origin?: boolean
  source?: string
}) {
  const { s, pop, toast } = useApp(),
    p = s.prefs
  const [q, setQ] = useState(place.address),
    [city, setCity] = useState(p.city)
  const [results, setResults] = useState<Place[]>([]),
    [picked, setPicked] = useState<Place | undefined>(hasPoint(place) ? place : undefined)
  const [msg, setMsg] = useState(''),
    [manual, setManual] = useState(false)
  const [lon, setLon] = useState(place.lon?.toString() || ''),
    [lat, setLat] = useState(place.lat?.toString() || '')
  const { busy, run } = useTask()
  const isArt = place.address.includes('中国美术学院')
  const search = (name = q) =>
    run(async () => {
      if (!name.trim()) return toast('先输入地址或地标')
      setMsg('')
      setResults([])
      const results = await geocode(name, { ...p, city })
      setResults(results)
      if (!results.length) setMsg('没找到匹配地点，可保存地址，之后手填通勤或坐标。')
    })
  function choose(x: Place) {
    setPicked(x)
    setQ(x.address)
    setLon(String(x.lon ?? ''))
    setLat(String(x.lat ?? ''))
  }
  function edit(v: string) {
    setPicked(undefined)
    setQ(v)
    setResults([])
    setMsg('')
    setLon('')
    setLat('')
  }
  const save = () => {
    if (!q.trim()) return toast('请填写地点')
    let value: Place = picked || blankPlace(q.trim())
    if (manual && (lon || lat)) {
      value = { ...value, lon: num(lon), lat: num(lat) }
      if (!hasPoint(value)) return toast('请填写有效的经纬度')
    }
    pop()
    onSave(value)
  }
  return (
    <Sheet
      title={isArt ? '选择校区' : origin ? '设置出发点' : '确认工作地点'}
      footer={
        <>
          <button className="btn outline" onClick={() => pop()}>
            稍后确认
          </button>
          <button
            className="btn primary"
            disabled={busy || !q.trim() || (!picked && isArt && q === place.address)}
            onClick={save}
          >
            {picked || manual ? '确认地点' : '保存地址'}
          </button>
        </>
      }
    >
      {source && (
        <div className="soft">
          <small>招聘原文</small>
          <b className="block">{source}</b>
        </div>
      )}
      {isArt && (
        <Multi title="候选校区" sub="请核对原文">
          {art.map((a) => (
            <SelectRow
              key={a}
              label={a.replace('中国美术学院', '')}
              active={q === a}
              onClick={() => {
                edit(a)
                setPicked(blankPlace(a))
              }}
            />
          ))}
        </Multi>
      )}
      {origin && (
        <Multi title="浙江工业大学" sub="选择校区，再搜索定位">
          <Options
            items={campuses}
            value={q.replace('浙江工业大学', '')}
            onChange={(c) => {
              setCity(c === '莫干山校区' ? '湖州' : '杭州')
              edit('浙江工业大学' + c)
            }}
          />
        </Multi>
      )}
      <div className="place-grid">
        <Input label="城市" value={city} onChange={setCity} />
        <Input
          label="详细地址或地标"
          value={q}
          placeholder="地点或街道门牌号"
          onChange={edit}
          maxLength={160}
        />
      </div>
      <button className="wide-btn pale" disabled={busy} onClick={() => search()}>
        {busy ? <Spinner /> : <Search size={17} />}搜索地点并获取坐标
      </button>
      <small className="fine">
        搜索时将城市与地址交给{p.mapOn ? '高德地图' : '系统地址服务'}。选择具体结果后，可计算直线距离。
      </small>
      {msg && <Note kind="info">{msg}</Note>}
      {results.map((r, i) => (
        <SelectRow
          key={i}
          label={(r.name || r.address) + (origin ? '' : ' · ' + kmLabel(distance(p.origin, r)))}
          sub={r.address}
          active={r === picked}
          onClick={() => choose(r)}
        />
      ))}
      {picked && hasPoint(picked) && (
        <div className="fine green">
          已定位至 {picked.name} · {picked.lon!.toFixed(5)}, {picked.lat!.toFixed(5)}
        </div>
      )}
      <button className="text-btn" onClick={() => setManual(!manual)}>
        {manual ? '收起坐标' : '手动填写坐标（选填）'}
      </button>
      {manual && (
        <>
          <div className="two">
            <Input label="经度（高德坐标）" value={lon} onChange={setLon} inputMode="decimal" />
            <Input label="纬度" value={lat} onChange={setLat} inputMode="decimal" />
          </div>
          <small className="fine">坐标系为 GCJ-02。仅有地址时仍可手动填写路线。</small>
        </>
      )}
    </Sheet>
  )
}
export function OriginSheet() {
  const { s, pref, push, pop, toast } = useApp(),
    p = s.prefs
  const { busy, run } = useTask()
  function change(pl: Place, type: Prefs['originType']) {
    pref({ origin: pl, originType: type, ...(type === '学校' ? { school: pl } : {}) })
    pop()
    toast('已更新出发点，旧路线不会套用到新地点')
  }
  return (
    <Sheet title="从哪里出发">
      <div className="soft spread">
        <MapPin size={21} />
        <div>
          <small>当前出发点</small>
          <b className="block">{p.origin.address || '学校 · 请选择校区'}</b>
        </div>
      </div>
      <Row
        icon={<School />}
        label="学校"
        value={p.school.name || '选择校区'}
        click={() => push(<PlacePicker place={p.school} origin onSave={(v) => change(v, '学校')} />)}
      />
      <Row
        icon={busy ? <Spinner /> : <LocateFixed />}
        label="使用当前位置"
        value={busy ? '定位中…' : '仅这一次'}
        click={() =>
          run(async () => {
            const place = await locate()
            push(
              <Sheet
                title="确认当前位置"
                footer={
                  <button
                    className="btn primary"
                    onClick={() => {
                      pop()
                      change(place, '当前位置')
                    }}
                  >
                    设为出发点
                  </button>
                }
              >
                <div className="soft">
                  <b>
                    {place.lon?.toFixed(5)}, {place.lat?.toFixed(5)}
                  </b>
                  <p>定位精度约 {place.accuracy || '未知'} 米。仅保存这次位置，不会在后台跟随。</p>
                </div>
              </Sheet>
            )
          })
        }
      />
      <Row
        icon={<MapPinned />}
        label="其他地点"
        value="手动设置"
        click={() =>
          push(
            <PlacePicker
              place={p.originType === '自定义' ? p.origin : blankPlace()}
              onSave={(v) => change(v, '自定义')}
            />
          )
        }
      />
      <p className="fine">直线距离根据两地坐标计算。出发点、出行方式变化后，需要重新核对往返时间和费用。</p>
    </Sheet>
  )
}
export function RouteSheet({ job, onSave }: { job: Job; onSave: (j: Job) => void }) {
  const { s, push, pop, toast } = useApp(),
    p = s.prefs
  const [place, updatePlace] = useState(job.place)
  const [route, update] = useState(currentRoute(job, p))
  const { busy, run } = useTask()
  const [manual, show] = useState(route.out == null)
  const [dirty, mark] = useState(false)
  const edited = { ...job, place, route },
    q = quote(edited, p)
  const change = (part: Partial<Route>) => {
    update({ ...route, ...part, source: '手动填写', outLine: undefined, backLine: undefined })
    mark(true)
  }
  const ok = () => {
    for (const m of [route.out, route.back])
      if (m != null && (!Number.isInteger(m) || m < 0 || m > 1440))
        return toast('通勤时间请填 0 至 1440 的整数')
    if ([route.outFee, route.backFee, route.km].some((n) => n != null && (n < 0 || n > 99999)))
      return toast('请核对距离和车费')
    pop()
    if (dirty) onSave(edited)
  }
  const input = (key: 'out' | 'back' | 'outFee' | 'backFee' | 'km', label: string) => (
    <Input
      label={label}
      type="number"
      inputMode={key === 'out' || key === 'back' ? 'numeric' : 'decimal'}
      min={0}
      placeholder="待补充"
      value={route[key]}
      onChange={(x) => change({ [key]: num(x) })}
    />
  )
  const leg = (outbound: boolean) => {
    const n = outbound ? route.out : route.back,
      fee = outbound ? route.outFee : route.backFee
    return (
      <div className="trip">
        <div className="tag">
          {outbound ? <ArrowRight size={15} /> : <ArrowLeft size={15} />}
          {outbound ? '去程' : '返程'}
        </div>
        <div className="grow">
          <h3>
            {n == null
              ? '时间待补充'
              : outbound
                ? relative(q.from, job.day) + '–' + job.start
                : job.end + '–' + relative(q.to, job.day)}
          </h3>
          <p>
            {outbound
              ? (p.origin.name || p.originType) + ' → ' + (place.name || '工作地点')
              : (place.name || '工作地点') + ' → ' + (p.origin.name || p.originType)}
          </p>
          <small>
            {n != null ? duration(n) : '待补充'} · 车费 {money(fee)}
          </small>
          {(outbound ? route.outLine : route.backLine) && (
            <small className="block">{outbound ? route.outLine : route.backLine}</small>
          )}
        </div>
      </div>
    )
  }
  return (
    <Sheet
      title="往返路线"
      footer={
        <>
          <button className="btn outline" onClick={() => run(() => openMap(place, p))}>
            在地图中查看
          </button>
          <button className="btn primary" onClick={ok} disabled={busy}>
            {dirty ? '保存路线' : '完成'}
          </button>
        </>
      }
    >
      <Row icon={<ModeIcon mode={p.mode} />} label={p.mode} value={route.source} />
      <Row
        icon={<MapPin />}
        label={place.address || '选择地点'}
        value={kmLabel(q.route.km)}
        click={() =>
          push(
            <PlacePicker
              place={place}
              onSave={(v) => {
                updatePlace(v)
                update({ ...currentRoute({ ...job, place: v, route: undefined }, p) })
                mark(true)
              }}
            />
          )
        }
      />
      {job.category !== '线上兼职' && (
        <>
          {p.mapOn ? (
            <button
              className="wide-btn pale"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const route = await planRoute(edited, p)
                  update(route)
                  mark(true)
                  show(false)
                })
              }
            >
              {busy ? <Spinner /> : <RouteIcon size={17} />}查询高德往返方案
            </button>
          ) : (
            <p className="fine">
              可在高德地图查看路线后手填时间和费用。设置高德 Web 服务 Key 后可在线查询。
            </p>
          )}
          {!hasPoint(p.origin) && p.mapOn && (
            <Note kind="info">先在首页「{p.originType}」中搜索并确认出发点坐标。</Note>
          )}
        </>
      )}
      {leg(true)}
      {leg(false)}
      <div className="between">
        <b>
          预计往返 {q.travelKnown ? duration(route.out! + route.back!) : '待补充'} · {money(q.fare)}
        </b>
        {job.category !== '线上兼职' && (
          <button className="text-btn" onClick={() => show(!manual)}>
            {manual ? '收起调整' : '手动调整'}
          </button>
        )}
      </div>
      {manual && job.category !== '线上兼职' && (
        <div className="stack">
          <div className="two">
            {input('out', '去程分钟')}
            {input('back', '返程分钟')}
          </div>
          <div className="two">
            {input('outFee', '去程车费（元）')}
            {input('backFee', '返程车费（元）')}
          </div>
          {distance(p.origin, place) == null && input('km', '直线距离（km，选填）')}
          <button className="text-btn" onClick={() => change({ back: route.out, backFee: route.outFee })}>
            返程与去程相同
          </button>
          <small className="fine">免费请填 0。留空会显示「待补充」，不计入实际时薪排名。</small>
        </div>
      )}
    </Sheet>
  )
}
