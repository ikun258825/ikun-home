import { useEffect, useState } from 'react'
import {
  Ban,
  Bus,
  CalendarClock,
  ChevronDown,
  Clock3,
  Database,
  FilterIcon,
  MapPin,
  Map,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash,
  UserRound,
  X,
} from 'lucide-react'
import {
  categories,
  Category,
  tenures,
  defaultFilter,
  Filter,
  num,
  modes,
  minutes,
  blankStore,
  monthDay,
  today,
  validDay,
  validTime,
  plus,
} from './domain'
import { listJobs, SortBy, brokerKey } from './engine'
import { getKeys, saveKey, services, android, call } from './platform'
import {
  useApp,
  Input,
  Confirm,
  Note,
  Options,
  Row,
  Multi,
  Switch,
  Sheet,
  Times,
  Page,
  SelectRow,
  useTask,
  mix,
  Spinner,
} from './ui'
import { OriginSheet } from './places'
import { Campus } from './visuals'

export function Personal({ done }: { done?: () => void }) {
  const { s, pop, pref, toast } = useApp()
  const [age, setAge] = useState(s.prefs.age?.toString() || ''),
    [gender, choose] = useState(s.prefs.gender || '未设置')
  return (
    <Sheet
      title="年龄和性别"
      footer={
        <button
          className="btn primary"
          onClick={() => {
            if (age && (!Number.isInteger(+age) || +age < 1 || +age > 120)) return toast('请核对年龄')
            pref({ age: num(age), gender: gender === '男' || gender === '女' ? gender : undefined })
            pop()
            done?.()
          }}
        >
          保存
        </button>
      }
    >
      <Input
        label="年龄（选填）"
        value={age}
        onChange={setAge}
        type="number"
        inputMode="numeric"
        placeholder="填周岁即可"
      />
      <Multi title="性别">
        <Options items={['未设置', '男', '女']} value={gender} onChange={choose} />
      </Multi>
      <Note kind="info">只在本机匹配明确的招聘要求。你没有填写或招聘未注明的条件，不会用于排除岗位。</Note>
    </Sheet>
  )
}
export function Blocking() {
  const { s, pop, pref, toast } = useApp()
  const [keys, setKeys] = useState(s.prefs.keywords),
    [blocked, block] = useState(s.prefs.blocked),
    [draft, type] = useState('')
  const typed = () =>
    draft
      .trim()
      .split(/[\n,，、;；]/)
      .map((x) => x.trim())
      .filter(Boolean)
  const add = () => {
    const list = typed()
    if (!list.length) return toast('输入想屏蔽的工作内容')
    setKeys([...new Set([...keys, ...list])])
    type('')
  }
  return (
    <Sheet
      title="屏蔽偏好"
      footer={
        <button
          className="btn primary"
          onClick={() => {
            pref({ keywords: [...new Set([...keys, ...typed()])], blocked })
            pop()
            toast('已重新匹配未过期的岗位')
          }}
        >
          保存偏好
        </button>
      }
    >
      <Multi title="不想做的工作" sub="多选">
        <Options items={categories} cols={3} value={blocked} onChange={(c) => block(mix(blocked, c))} />
      </Multi>
      <Multi title="关键词" sub="可用逗号分隔">
        <div className="inline-input">
          <input
            aria-label="关键词"
            value={draft}
            maxLength={140}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') add()
            }}
            placeholder="例如 拉新、发传单"
          />
          <button className="icon primary" aria-label="添加关键词" onClick={add}>
            <Plus />
          </button>
        </div>
        <div className="chips">
          {keys.map((k) => (
            <button key={k} onClick={() => setKeys(mix(keys, k))}>
              {k}
              <X size={14} />
            </button>
          ))}
        </div>
      </Multi>
      <Note kind="info">
        屏蔽偏好持续生效，适用于以后导入的消息。比如屏蔽「拉新」，会保留明确写着「无需拉新」的岗位。点关键词可移除。
      </Note>
    </Sheet>
  )
}
function SimpleSettings({ kind }: { kind: 'mode' | 'tenure' | 'hours' }) {
  const { s, pop, pref, toast, setFilter, filter } = useApp(),
    p = s.prefs
  const [start, setStart] = useState(p.dayStart),
    [end, setEnd] = useState(p.dayEnd)
  return kind === 'hours' ? (
    <Sheet
      title="每日可用时间"
      footer={
        <button
          className="btn primary"
          onClick={() => {
            if (!validTime(start) || !validTime(end) || minutes(start) >= minutes(end))
              return toast('结束时间应晚于开始时间')
            pref({ dayStart: start, dayEnd: end })
            pop()
          }}
        >
          保存时段
        </button>
      }
    >
      <Times
        start={start}
        end={end}
        onChange={(x, y) => {
          setStart(x)
          setEnd(y)
        }}
      />
      <Note kind="info">每天的空档会扣除课程和活动，超过这个时间范围的岗位仍保留提醒。</Note>
    </Sheet>
  ) : kind === 'mode' ? (
    <Sheet title="出行方式">
      {modes.map((v) => (
        <SelectRow
          key={v}
          label={v}
          active={p.mode === v}
          onClick={() => {
            pref({ mode: v })
            pop()
          }}
        />
      ))}
      <small className="fine">出行方式变更后请重新核对时间与车费。骑行费用可手填。</small>
    </Sheet>
  ) : (
    <Sheet title="工作天数">
      {tenures.map((v, i) => (
        <SelectRow
          key={v}
          label={v}
          sub={
            ['优先展示一天即可完成的工作', '只看不要求连做的短工', '接受连续多天的短工', '只看长期岗位'][i]
          }
          active={v === p.tenure}
          onClick={() => {
            pref({ tenure: v })
            setFilter({ ...filter, tenure: v })
            pop()
          }}
        />
      ))}
    </Sheet>
  )
}

export function AISettings() {
  const { s, pop, pref, toast, demo } = useApp()
  const [provider, setProvider] = useState(
    services.find((v) => v.endpoint === s.prefs.aiEndpoint) || services[0]
  )
  const [key, type] = useState(''),
    [model, modelChange] = useState(s.prefs.aiModel),
    [saved, update] = useState(false)
  const { busy, run } = useTask()
  useEffect(() => {
    getKeys()
      .then((v) => update(v.ai))
      .catch(() => {})
  }, [])
  const save = (remove = false) =>
    run(async () => {
      if (demo) return toast('请退出体验模式后再配置')
      if (!android) return toast('请在安卓应用内设置密钥')
      if (!remove && !key.trim() && (!saved || provider.endpoint !== s.prefs.aiEndpoint))
        return toast('请填写所选服务的 API Key')
      if (!remove && !model.trim()) return toast('请填写模型名称')
      if (key.trim() || remove) await saveKey('ai', remove ? '' : key, provider.endpoint)
      pref({ aiEndpoint: provider.endpoint, aiModel: model.trim() || provider.model })
      pop()
      toast(remove ? '已删除密钥' : '已保存，仍需逐次选择发送内容')
    })
  return (
    <Sheet
      title="云端 AI 分析"
      footer={
        <button className="btn primary" disabled={busy} onClick={() => save()}>
          {busy ? <Spinner /> : '保存设置'}
        </button>
      }
    >
      <Note kind="info">
        可选。默认只在本地解析。每次需在导入预览中勾选、核对文字，确认后才会发送到所选服务。调用可能产生服务商费用。
      </Note>
      <Multi title="服务商">
        <Options
          items={services.map((v) => v.name)}
          value={provider.name}
          onChange={(v) => {
            const next = services.find((p) => p.name === v)!
            setProvider(next)
            modelChange(next.model)
            type('')
          }}
        />
      </Multi>
      <Input label="模型名称" value={model} onChange={modelChange} />
      <Input
        type="password"
        autoComplete="off"
        label="API Key"
        value={key}
        onChange={type}
        placeholder={
          saved && provider.endpoint === s.prefs.aiEndpoint ? '已保存在本机 · 留空不变' : '输入服务密钥'
        }
      />
      {saved && (
        <button className="text-btn orange" onClick={() => save(true)}>
          删除 AI 密钥
        </button>
      )}
    </Sheet>
  )
}
export function MapSettings() {
  const { s, pop, pref, toast, demo } = useApp()
  const [key, type] = useState(''),
    [city, choose] = useState(s.prefs.city)
  const { busy, run } = useTask()
  const save = (remove = false) =>
    run(async () => {
      if (demo) return toast('请退出体验模式后再配置')
      const mapOn = remove ? false : key.trim() ? true : s.prefs.mapOn
      if (key.trim() || remove) await saveKey('map', remove ? '' : key)
      pref({ mapOn, city: city.trim() })
      pop()
      toast(remove ? '已删除高德密钥' : '已保存地图偏好')
    })
  return (
    <Sheet
      title="地图与路线"
      footer={
        <button className="btn primary" disabled={busy} onClick={() => save()}>
          {busy ? <Spinner /> : '保存设置'}
        </button>
      }
    >
      <Input label="默认搜索城市" value={city} onChange={choose} />
      <p>无密钥时，可用手机系统定位和地址搜索，也可手动填写坐标、时间及车费，或跳到高德地图查路线。</p>
      <Input
        label="高德 Web 服务 Key（选填）"
        type="password"
        autoComplete="off"
        value={key}
        onChange={type}
        placeholder={s.prefs.mapOn ? '已保存在本机 · 留空不变' : '输入个人 Web 服务 Key'}
      />
      <Note kind="info">
        配置后，点「搜索地点」会向高德提交城市和地址，点「查询高德往返方案」会提交两地坐标与出行时间。服务可能有配额或费用。结果为估算，请核对末班车和票价。
      </Note>
      {s.prefs.mapOn && (
        <button className="text-btn orange" onClick={() => save(true)}>
          删除地图密钥
        </button>
      )}
    </Sheet>
  )
}

function DataSettings() {
  const { s, set, pop, push, toast, go, showDemo, select, demo, setFilter } = useApp()
  const past = s.jobs.filter((j) => plus(j.day, j.minDays - 1) < today())
  const clear = () =>
    push(
      <Confirm
        title="清空本机记录？"
        body="将清除所有岗位、原文、课表、日程、偏好及服务密钥。原始 ZIP 和微信中的消息不会改变。此操作无法撤销。"
        ok="清空数据"
        danger
        onYes={() => {
          const clean = blankStore()
          set(() => clean)
          setFilter(defaultFilter(clean.prefs))
          go('home')
          select(today())
          pop()
          if (android && !demo) call('wipe').catch(() => toast('服务密钥未删除，请单独移除'))
        }}
      />
    )
  return (
    <Page title="本地数据管理">
      <div className="card rows">
        <Row label="已导入报价" value={s.jobs.length + ' 条'} />
        <Row label="待确认记录" value={s.pending.length + ' 条'} />
        <Row label="课程与活动" value={s.courses.length + s.activities.length + ' 条'} />
        <Row label="已确认兼职" value={s.bookings.length + ' 班'} />
      </div>
      <h3 className="section-title">已标满的中介</h3>
      <div className="card rows">
        {!s.full.length && <p className="muted">暂无标记</p>}
        {s.full.map((k) => {
          const j = s.jobs.find((j) => brokerKey(j) === k)
          return j ? (
            <Row
              key={k}
              label={j.title + ' · ' + (j.sender || '发布人未注明')}
              value={monthDay(j.day) + ' 恢复'}
              click={() =>
                push(
                  <Confirm
                    title="恢复这家报价？"
                    body="恢复后将重新比较该班次的可用报价。"
                    ok="确认恢复"
                    onYes={() => set((v) => ({ ...v, full: v.full.filter((x) => x !== k) }))}
                  />
                )
              }
            />
          ) : null
        })}
      </div>
      <div className="card rows">
        <Row
          label="清理过期岗位"
          value={past.length + ' 条'}
          click={() =>
            push(
              <Confirm
                title="清理过期岗位？"
                body="只删除已结束的岗位及其招聘原文，不影响已确认的日程。"
                ok="清理"
                onYes={() => {
                  set((v) => ({
                    ...v,
                    jobs: v.jobs.filter((j) => !past.includes(j)),
                    full: v.full.filter((k) => !past.some((j) => brokerKey(j) === k)),
                  }))
                  toast('过期岗位已清理')
                }}
              />
            )
          }
        />
        <Row
          label={demo ? '退出示例体验' : '体验示例数据'}
          value={demo ? '返回我的数据' : '独立体验'}
          click={() => showDemo(!demo)}
        />
        {!demo && <Row label={<span className="orange">清空本机数据</span>} icon={<Trash />} click={clear} />}
      </div>
      <p className="fine">
        数据保存在此设备的应用空间内。清除应用数据或卸载会删除本机记录。不会主动读取微信，也不会替你报名或联系中介。
      </p>
    </Page>
  )
}
export function Settings() {
  const { s, push, demo, showDemo } = useApp(),
    p = s.prefs
  return (
    <div className="screen settings">
      <header className="top">
        <h1>偏好</h1>
      </header>
      <div className="scroll core">
        <div className="pref-banner">
          <h3>我的找活偏好</h3>
          <p>新导入的岗位也会沿用</p>
          <Campus />
        </div>
        <h4>个人与出行</h4>
        <div className="card rows">
          <Row
            icon={<UserRound />}
            label="年龄和性别"
            value={[p.age ? p.age + ' 岁' : '', p.gender].filter(Boolean).join(' · ') || '未设置'}
            click={() => push(<Personal />)}
          />
          <Row
            icon={<MapPin />}
            label="常用出发点"
            value={p.origin.name || '学校 · 选择校区'}
            click={() => push(<OriginSheet />)}
          />
          <Row
            icon={<Bus />}
            label="出行方式"
            value={p.mode}
            click={() => push(<SimpleSettings kind="mode" />)}
          />
          <Row
            icon={<Clock3 />}
            label="每日可用时间"
            value={p.dayStart + '–' + p.dayEnd}
            click={() => push(<SimpleSettings kind="hours" />)}
          />
          <Row
            icon={<Map />}
            label="地图与路线"
            value={p.mapOn ? '高德地图' : '系统定位'}
            click={() => push(<MapSettings />)}
          />
        </div>
        <h4>筛选偏好</h4>
        <div className="card rows">
          <Row
            icon={<CalendarClock />}
            label="工作天数"
            value={p.tenure}
            click={() => push(<SimpleSettings kind="tenure" />)}
          />
          <Row
            icon={<Ban />}
            label="屏蔽类型"
            value={p.blocked.length ? p.blocked.length + ' 类' : '未设置'}
            click={() => push(<Blocking />)}
          />
          <Row
            icon={<FilterIcon />}
            label="屏蔽关键词"
            value={p.keywords.length ? p.keywords.length + ' 个' : '未设置'}
            click={() => push(<Blocking />)}
          />
        </div>
        <h4>AI 与隐私</h4>
        <div className="card rows">
          <Row
            icon={<Sparkles />}
            label="云端 AI 分析"
            value="每次由我选择"
            click={() => push(<AISettings />)}
          />
          <Row icon={<Database />} label="本地数据管理" click={() => push(<DataSettings />)} />
        </div>
        <div className="footnote">
          <ShieldCheck size={14} />
          仅发送选中并确认的文字
        </div>
        <button className="text-btn center" onClick={() => showDemo(!demo)}>
          {demo ? '退出示例体验' : '体验示例数据'}
        </button>
      </div>
    </div>
  )
}

function TimeFilter({
  f,
  onSave,
  initialDay,
}: {
  f: Filter
  initialDay: string
  onSave: (f: Filter, day: string) => void
}) {
  const { pop, toast } = useApp()
  const [d, jump] = useState(initialDay),
    [start, a] = useState(f.start),
    [end, b] = useState(f.end)
  return (
    <Sheet
      title="上班时段"
      footer={
        <>
          <button
            className="btn outline"
            onClick={() => {
              a('')
              b('')
            }}
          >
            全天
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (!validDay(d)) return toast('请选择日期')
              if ((start || end) && (!validTime(start) || !validTime(end) || start === end))
                return toast('请核对起止时间')
              onSave({ ...f, start, end }, d)
              pop()
            }}
          >
            确认时段
          </button>
        </>
      }
    >
      <Input label="日期" type="date" value={d} onChange={jump} />
      <Times
        start={start}
        end={end}
        onChange={(x, y) => {
          a(x)
          b(y)
        }}
      />
      <p className="fine">
        只看上班时间完整落在指定时段的岗位。课表冲突单独标注。若只想按课表提醒，时段选全天。
      </p>
    </Sheet>
  )
}
const payChoices = [
  ['总薪资', '班', '按列表中当天的总薪资筛选。区间报价按低值计算。'],
  ['实际时薪', '小时', '扣除车费和每班扣费，计入往返时间。'],
  ['招聘时薪', '小时', '只看按小时报价的岗位，未填通勤也能筛选。'],
  ['月薪', '月', '按招聘信息中的月工资筛选。'],
  ['计件单价', '件', '按招聘信息中每件、每单或每条的报价筛选。'],
] as const

export function FilterSheet() {
  const { filter, setFilter, s, ev, day, sort, push, pop, select, toast } = useApp()
  const [f, update] = useState(filter),
    [d, pick] = useState(day)
  const [custom, customize] = useState(f.distance != null && ![3, 5, 10].includes(f.distance))
  const patch = (p: Partial<Filter>) => update({ ...f, ...p })
  const count = listJobs(s, d, f, sort, ev).cards.length
  const distance = f.distance == null ? '不限' : f.distance + ' km'
  const checked = f.categories.length ? f.categories : ['不限']
  const unit = payChoices.find(([name]) => name === f.payBasis)![1]
  const payLabel = unit === '小时' ? '时薪' : f.payBasis
  const pickPay = () =>
    push(
      <Sheet title="按哪种薪资筛选">
        {payChoices.map(([name, , description]) => (
          <SelectRow
            key={name}
            label={name}
            sub={description}
            active={name === f.payBasis}
            onClick={() => {
              if (name !== f.payBasis) patch({ payBasis: name, rateMin: undefined, rateMax: undefined })
              pop()
            }}
          />
        ))}
      </Sheet>
    )
  return (
    <Sheet
      title="筛选条件"
      footer={
        <>
          <button
            className="btn outline narrow"
            onClick={() => {
              update(defaultFilter(s.prefs))
              pick(day)
              customize(false)
            }}
          >
            重置
          </button>
          <button
            className="btn primary"
            onClick={() => {
              if (
                (f.distance ?? 0) < 0 ||
                (f.rateMin ?? 0) < 0 ||
                (f.rateMax ?? 0) < 0 ||
                (f.rateMin ?? 0) > (f.rateMax ?? Infinity)
              )
                return toast('请核对距离和薪资范围')
              select(d)
              setFilter(f)
              pop()
            }}
          >
            查看 {count} 份兼职
          </button>
        </>
      }
    >
      <Multi
        title="直线距离"
        sub={
          <>
            <MapPin size={14} />从{s.prefs.originType}出发
          </>
        }
      >
        <Options
          cols={5}
          items={['不限', '3 km', '5 km', '10 km', '自定义']}
          value={custom ? '自定义' : distance}
          onChange={(v) => {
            customize(v === '自定义')
            if (v !== '自定义') patch({ distance: v === '不限' ? undefined : parseInt(v) })
          }}
        />
        {custom && (
          <Input
            label="最大距离（km）"
            type="number"
            inputMode="decimal"
            onChange={(v) => patch({ distance: num(v) })}
            value={f.distance}
          />
        )}
      </Multi>
      <Multi
        title="薪资区间"
        sub={
          <button className="pay-choice" onClick={pickPay} aria-label={'切换薪资类型，当前为' + f.payBasis}>
            {f.payBasis} · 元 / {unit} <ChevronDown size={15} />
          </button>
        }
      >
        <div className="interval">
          <input
            aria-label={'最低' + payLabel}
            inputMode="decimal"
            type="number"
            min={0}
            placeholder="不限"
            value={f.rateMin ?? ''}
            onChange={(e) => patch({ rateMin: num(e.target.value) })}
          />
          <span>–</span>
          <input
            aria-label={'最高' + payLabel}
            type="number"
            min={0}
            inputMode="decimal"
            placeholder="不限"
            value={f.rateMax ?? ''}
            onChange={(e) => patch({ rateMax: num(e.target.value) })}
          />
        </div>
      </Multi>
      <Row
        label="上班时段"
        value={monthDay(d) + ' · ' + (f.start ? f.start + '–' + f.end : '全天')}
        click={() =>
          push(
            <TimeFilter
              f={f}
              initialDay={d}
              onSave={(next, date) => {
                pick(date)
                update(next)
              }}
            />
          )
        }
      />
      <Multi title="结算方式">
        <Options
          cols={5}
          items={['不限', '日结', '周结', '月结', '完工结'] as const}
          value={f.settlement}
          onChange={(settlement) => patch({ settlement })}
        />
      </Multi>
      <Multi title="工作天数">
        <Options cols={4} items={tenures} value={f.tenure} onChange={(tenure) => patch({ tenure })} />
      </Multi>
      <Multi title="工作类型" sub="可多选">
        <Options
          cols={4}
          items={['不限', ...categories.slice(0, 6), '更多']}
          value={checked}
          onChange={(v) => {
            if (v === '更多')
              push(<AllCategories checked={f.categories} onSave={(categories) => patch({ categories })} />)
            else patch({ categories: v === '不限' ? [] : mix(f.categories, v as Category) })
          }}
        />
        {f.categories.some((c) => categories.indexOf(c) >= 6) && (
          <small className="fine">{f.categories.join('、')}</small>
        )}
      </Multi>
      <div>
        <Switch
          label="按年龄和性别匹配"
          checked={f.match}
          onChange={(match) => {
            patch({ match })
            if (match && !s.prefs.age && !s.prefs.gender) push(<Personal />)
          }}
        />
        <Row
          label="屏蔽偏好"
          value={s.prefs.keywords.length + ' 个关键词'}
          click={() => push(<Blocking />)}
        />
      </div>
      {(f.rateMin != null || f.rateMax != null || f.distance != null) && (
        <small className="fine">
          缺少对应薪资或距离的岗位暂不计入。
          {f.payBasis === '实际时薪' && (f.rateMin != null || f.rateMax != null)
            ? '尚未填写通勤时，可按总薪资或招聘时薪筛选。'
            : '可重置筛选查看其他岗位。'}
        </small>
      )}
    </Sheet>
  )
}
function AllCategories({ checked, onSave }: { checked: Category[]; onSave: (v: Category[]) => void }) {
  const [v, set] = useState(checked),
    { pop } = useApp()
  return (
    <Sheet
      title="工作类型"
      footer={
        <button
          className="btn primary"
          onClick={() => {
            onSave(v)
            pop()
          }}
        >
          确认
        </button>
      }
    >
      <Options cols={3} items={categories} value={v} onChange={(c) => set(mix(v, c))} />
    </Sheet>
  )
}
export function SortSheet() {
  const { sort, setSort, pop } = useApp()
  return (
    <Sheet title="排序方式">
      {(['总薪资', '距离最近', '实际时薪', '最新导入'] as SortBy[]).map((t, i) => (
        <SelectRow
          key={t}
          label={t}
          active={sort === t}
          sub={
            [
              '当天工资从高到低，区间报价按低值排序',
              '按出发点到工作地点的直线距离',
              '扣除车费和每班扣费，计入往返时间',
              '最近导入的消息优先',
            ][i]
          }
          onClick={() => {
            setSort(t)
            pop()
          }}
        />
      ))}
    </Sheet>
  )
}
