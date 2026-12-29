import { useMemo, useState } from 'react'
import {
  MapPin,
  Check,
  ChevronRight,
  FileArchive,
  LockKeyhole,
  PenLine,
  ShieldCheck,
  Sparkles,
  Trash2,
  Files,
  ChevronDown,
} from 'lucide-react'
import {
  Job,
  blankJob,
  blankPlace,
  categories,
  genderRules,
  settlements,
  shortDate,
  orderedDays,
  dateLabel,
  num,
  validDay,
  validTime,
  plus,
  money,
  today,
} from './domain'
import { jobError, mergeImports, shiftKey, offerKey, labelPay, currentRoute, hasPoint } from './engine'
import {
  useApp,
  Confirm,
  Multi,
  Options,
  PAGE_SIZE,
  PagedRows,
  Note,
  Page,
  Row,
  Sheet,
  Times,
  Input,
  Switch,
  Spinner,
  useTask,
  mix,
  Empty,
} from './ui'
import { PlacePicker, RouteSheet } from './places'
import { shiftPay, shiftLabel, timeLabel, spanLabel } from './pay'
import { wageSuggestion } from './import/wage'
import { getKeys, redact, suggest, services } from './platform'
import { AISettings } from './settings'

export function EditJob({
  job,
  onSave,
  manual = false,
}: {
  job: Job
  onSave: (j: Job) => void
  manual?: boolean
}) {
  const [j, setJ] = useState(job)
  const { push, pop, s, toast } = useApp()
  const patch = (part: Partial<Job>) => setJ((old) => ({ ...old, ...part }))
  const submit = () => {
    const err = jobError(j)
    if (err) return toast('请' + err)
    const out: Job = {
      ...j,
      review: [],
      payChecked: true,
      title: j.title.trim(),
      desc: j.desc.trim(),
      place: j.category === '线上兼职' && !j.place.address ? blankPlace('线上') : j.place,
    }
    if (manual && !out.raw)
      out.raw = [out.title, out.day + ' ' + j.start + '–' + j.end, labelPay(j), j.place.address, j.desc]
        .filter(Boolean)
        .join('\n')
    pop()
    onSave(out)
  }
  const field = (
    key:
      | 'amount'
      | 'amountMax'
      | 'minAge'
      | 'maxAge'
      | 'deposit'
      | 'deduction'
      | 'trainingPay'
      | 'trainingDays',
    label: string,
    placeholder = '未注明'
  ) => (
    <Input
      label={label}
      type="number"
      inputMode="decimal"
      min={0}
      placeholder={placeholder}
      value={j[key]}
      onChange={(v) => patch({ [key]: num(v) })}
    />
  )
  const estimate = shiftPay(j)
  const suggestion = useMemo(() => wageSuggestion(job), [job])
  const [adopted, accept] = useState(false)
  const [details, expand] = useState(manual || !!j.trainingPay)
  const includeExtra = !!job.overtimeEnd && j.end === job.overtimeEnd
  const toggleExtra = (checked: boolean) => {
    const rest = Math.max(0, j.rest + (checked ? 1 : -1) * (job.overtimeRest || 0))
    patch({
      end: checked ? job.overtimeEnd : j.regularEnd || job.end,
      regularEnd: checked ? j.end : j.regularEnd,
      rest,
    })
  }
  const draft = () => {
    const todo = j.review.filter(
      (t) =>
        ![
          '日期待确认',
          '时间待确认',
          '地点待确认',
          '薪资待确认',
          '草稿待核对',
          '补充岗位名称',
          '确认上班日期',
          '确认上班和下班时间',
          '补充工作地点',
        ].includes(t)
    )
    const error = jobError(j)
    if (error) todo.unshift(error)
    if (j.amount == null) todo.push('薪资待确认')
    if (!todo.length) todo.push('草稿待核对')
    onSave({
      ...j,
      payChecked: j.payChecked || j.amount !== job.amount || j.unit !== job.unit,
      title: j.title.trim() || job.title,
      review: [...new Set(todo)],
    })
    pop()
    toast('修改已保留，请在预览页保存或导入')
  }
  return (
    <Page
      title={manual ? '添加兼职' : job.review.length ? '核对岗位' : '编辑岗位'}
      footer={
        <>
          {!!job.review.length && (
            <button className="btn outline" onClick={draft}>
              稍后再核对
            </button>
          )}
          <button className="btn primary" onClick={submit}>
            {manual ? '保存兼职' : job.review.length ? '确认信息无误' : '保存修改'}
          </button>
        </>
      }
    >
      {job.review.length > 0 && <Note>{job.review.join(' · ')}</Note>}
      {job.raw && (
        <details className="card raw-card" open={!!job.review.length}>
          <summary>
            对照招聘原文 <ChevronDown size={16} />
          </summary>
          <p className="pre">{job.raw}</p>
        </details>
      )}
      <div className="card stack">
        <Input
          label="岗位名称"
          value={j.title}
          placeholder="例 展会签到员"
          maxLength={60}
          onChange={(title) => patch({ title })}
        />
        <Input label="上班日期" type="date" value={j.day} onChange={(day) => patch({ day })} />
        <Times
          labels={['上班', '下班']}
          start={j.start}
          end={j.end}
          onChange={(start, end) => patch({ start, end })}
        />
        {j.end && j.end < j.start && <small className="fine">下班时间为次日 {j.end}</small>}
        {job.overtimeEnd && (
          <Switch
            label={'按加班至 ' + job.overtimeEnd + ' 计算'}
            checked={includeExtra}
            onChange={toggleExtra}
          />
        )}
        {j.notes?.map((n) => (
          <small key={n} className="fine">
            {n}
          </small>
        ))}
        <Input
          label="工作地址"
          placeholder="可直接填写完整地址"
          value={j.place.address}
          onChange={(v) => patch({ place: blankPlace(v), route: undefined })}
        />
        <button
          className="wide-btn pale"
          onClick={() =>
            push(
              <PlacePicker
                place={j.place}
                source={job.place.address ? '地址 ' + job.place.address : undefined}
                onSave={(v) => patch({ place: v, route: undefined })}
              />
            )
          }
        >
          <MapPin size={17} />
          {j.place.address.includes('中国美术学院')
            ? '选择校区'
            : hasPoint(j.place)
              ? '已定位 · 更换地点'
              : '选择地点和坐标'}
        </button>
      </div>
      <div className="card stack">
        <h3>工资与费用</h3>
        {suggestion && !adopted && (
          <Row
            label="原文报价"
            value={'采用 ' + labelPay({ ...job, ...suggestion })}
            click={() => {
              patch(suggestion)
              accept(true)
            }}
          />
        )}
        <div className="two">
          {field(
            'amount',
            j.trainingDays
              ? '常规工资（元）'
              : (adopted ? suggestion?.amountMax : job.amountMax) != null
                ? '工资下限（元）'
                : '工资（元）'
          )}
          <label className="field">
            <span>计薪单位</span>
            <select value={j.unit} onChange={(e) => patch({ unit: e.target.value as Job['unit'] })}>
              {['时', '天', '次', '件', '月'].map((u) => (
                <option key={u} value={u}>
                  元 / {u}
                </option>
              ))}
            </select>
          </label>
        </div>
        {(adopted ? suggestion?.amountMax : job.amountMax) != null &&
          field('amountMax', '工资上限（元）', '留空改为固定报价')}
        {(adopted ? suggestion?.minimumPay : job.minimumPay) && (
          <Switch label="起步价" checked={!!j.minimumPay} onChange={(minimumPay) => patch({ minimumPay })} />
        )}
        <div className="two">
          <Input
            label="不计薪休息（分钟）"
            type="number"
            min={0}
            value={j.rest}
            onChange={(v) => patch({ rest: Number(v) })}
          />
          {field('deduction', '每班另扣（元）', '如保险费用')}
        </div>
        {j.amount != null && (
          <div className="soft mint shift-preview">
            <div className="between">
              <span>{estimate.training ? '首个培训日' : '当天总薪资'}</span>
              <b>{shiftLabel(j, estimate)}</b>
            </div>
            {estimate.span != null && estimate.paid > 0 && j.rest >= 0 && (
              <small>
                上班 {spanLabel(estimate.span)}
                {j.unit === '时' && !estimate.training ? ' · 计薪 ' + spanLabel(estimate.paid) : ''}
              </small>
            )}
          </div>
        )}
        {job.review.includes('休息是否计薪') && <Note>请确认休息期间是否计薪。带薪休息请填 0。</Note>}
        <div className="two">
          {field('deposit', '押金（元）')}
          <label className="field">
            <span>结算方式</span>
            <select
              value={j.settlement}
              onChange={(e) => patch({ settlement: e.target.value as Job['settlement'] })}
            >
              {settlements.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <Options
          items={['包餐', '不包餐', '未注明'] as const}
          value={j.meal}
          onChange={(meal) => patch({ meal })}
        />
        <Row
          label="往返路线"
          value={currentRoute(j, s.prefs).out == null ? '选填' : '已填写'}
          click={() => {
            if (!validDay(j.day) || !validTime(j.start) || !validTime(j.end)) return toast('先确认日期和时间')
            push(<RouteSheet job={j} onSave={(v) => patch({ place: v.place, route: v.route })} />)
          }}
        />
      </div>
      <div className="card stack">
        <Multi title="工作类型">
          <Options
            items={categories}
            value={j.category}
            onChange={(category) => patch({ category })}
            cols={3}
          />
        </Multi>
        <Multi title="性别要求">
          <Options items={genderRules} cols={3} value={j.sex} onChange={(sex) => patch({ sex })} />
        </Multi>
        <div className="two">
          {field('minAge', '最低年龄')}
          {field('maxAge', '最高年龄')}
        </div>
        <Input
          label="最少连做天数"
          type="number"
          inputMode="numeric"
          min={1}
          max={90}
          value={j.minDays || ''}
          onChange={(v) => patch({ minDays: Number(v) })}
        />
        {j.minDays > 1 && j.minDays <= 90 && validDay(j.day) && (
          <small className="fine">
            从 {dateLabel(j.day)} 至 {dateLabel(plus(j.day, j.minDays - 1))}，暂按每天相同时段计算。
          </small>
        )}
        <Switch label="长期工" checked={j.long} onChange={(long) => patch({ long })} />
        {(j.minDays > 1 || j.trainingDays != null) && (
          <div className="two">
            {field('trainingDays', '前几天培训', '可选')}
            {field('trainingPay', '培训日薪（元）', '可选')}
          </div>
        )}
      </div>
      <div className="card stack">
        <button className="between" onClick={() => expand(!details)}>
          <h3>工作内容与来源</h3>
          <ChevronDown size={18} />
        </button>
        {details && (
          <>
            <div className="two">
              <Input label="发布人" value={j.sender} onChange={(sender) => patch({ sender })} />
              <Input label="微信群" value={j.group} onChange={(group) => patch({ group })} />
            </div>
            <label className="field">
              <span>工作内容、报名说明</span>
              <textarea value={j.desc} rows={5} onChange={(e) => patch({ desc: e.target.value })} />
            </label>
          </>
        )}
      </div>
    </Page>
  )
}

export function addManual(push: (v: React.ReactNode) => void, day: string, onSave: (j: Job) => void) {
  push(<EditJob manual job={blankJob(day)} onSave={onSave} />)
}
function AIPreview({ jobs, apply }: { jobs: Job[]; apply: (list: Job[]) => void }) {
  const { s, push, pop, toast, demo } = useApp()
  const [parts, setParts] = useState(() => jobs.map(redact)),
    [selected, setSelected] = useState<number[]>([])
  const [advice, setAdvice] = useState<Partial<Job>[]>()
  const [editing, setEditing] = useState(-1),
    { busy, run } = useTask()
  const provider = services.find((p) => p.endpoint === s.prefs.aiEndpoint)
  const send = () =>
    run(async () => {
      if (demo) return toast('体验模式不会调用外部服务')
      if (!(await getKeys()).ai) {
        push(<AISettings />)
        return
      }
      if (selected.some((i) => !parts[i].trim())) return toast('请先填写要分析的片段')
      setAdvice(
        await suggest(
          selected.map((i) => parts[i]),
          s.prefs
        )
      )
    })
  const save = () => {
    if (!advice) return
    apply(
      jobs.map((j, i) => {
        const patch = advice[selected.indexOf(i)]
        return patch
          ? {
              ...j,
              ...patch,
              ...(patch.amount !== undefined || patch.unit !== undefined
                ? { amountMax: undefined, minimumPay: undefined }
                : {}),
              review: [...new Set([...j.review, '核对 AI 建议'])],
              route: patch.place ? undefined : j.route,
            }
          : j
      })
    )
    pop()
    toast('已填入建议，请核对后再导入')
  }
  return (
    <Sheet
      title={advice ? '核对 AI 建议' : '选择发送内容'}
      footer={
        <>
          <button className="btn outline" onClick={() => pop()}>
            取消
          </button>
          <button className="btn primary" disabled={busy || !selected.length} onClick={advice ? save : send}>
            {busy ? <Spinner /> : advice ? '填入待核对项' : '发送给 AI（' + selected.length + '）'}
          </button>
        </>
      }
    >
      {!advice ? (
        <>
          <p className="fine">只发送勾选的片段给 {provider?.name}。请先检查并删去文字中残留的个人信息。</p>
          <PagedRows items={parts}>
            {(t, i) => (
              <div key={jobs[i].id} className="snippet">
                <div className="between">
                  <button
                    className="flex-start grow"
                    onClick={() => setSelected(mix(selected, i))}
                    disabled={busy}
                  >
                    <span className={'check ' + (selected.includes(i) ? 'chosen' : '')}>
                      {selected.includes(i) && <Check size={15} />}
                    </span>
                    <b>{jobs[i].title}</b>
                  </button>
                  <button
                    className="icon"
                    disabled={busy}
                    aria-label="编辑片段"
                    onClick={() => setEditing(editing === i ? -1 : i)}
                  >
                    <PenLine size={17} />
                  </button>
                </div>
                {editing === i ? (
                  <textarea
                    aria-label="发送文字"
                    rows={6}
                    value={t}
                    disabled={busy}
                    onChange={(e) => setParts(parts.map((v, k) => (i === k ? e.target.value : v)))}
                  />
                ) : (
                  <p className="pre">{t}</p>
                )}
              </div>
            )}
          </PagedRows>
          <div className="soft spread">
            <ShieldCheck />
            <small>不会附加原始 ZIP、发布人、群名、课表或定位。没有勾选的片段不会发送。</small>
          </div>
        </>
      ) : (
        advice.map((a, n) => (
          <div key={n} className="soft">
            <b>{a.title || jobs[selected[n]].title}</b>
            <p>
              {[
                a.day,
                a.start,
                a.end,
                a.place?.address,
                a.amount != null ? money(a.amount) + '/' + (a.unit || jobs[selected[n]].unit) : '',
                a.rest != null ? '休息 ' + a.rest + ' 分钟' : '',
                a.deposit != null ? '押金 ' + money(a.deposit) : '',
              ]
                .filter(Boolean)
                .join(' · ') || '没有可补充的字段'}
            </p>
          </div>
        ))
      )}
    </Sheet>
  )
}
export interface Batch {
  jobs: Job[]
  names: string[]
  skipped: number
  count: number
  errors: string[]
}
export function ImportPage({ batch, pendingMode = false }: { batch: Batch; pendingMode?: boolean }) {
  const { s, set, select, pop, push, toast, go, chooseZIP } = useApp()
  const [jobs, update] = useState(() => {
    // Reopening the same shared message should not overwrite earlier corrections.
    const saved = new Map(s.pending.filter((j) => j.sourceId).map((j) => [j.sourceId, j]))
    const seen = new Set<string>()
    return batch.jobs.map((j) => {
      const old = j.sourceId ? saved.get(j.sourceId) : undefined
      if (!old || seen.has(j.sourceId)) return j
      seen.add(j.sourceId)
      return old
    })
  })
  const [ignored, ignore] = useState<string[]>([])
  const [group, setGroup] = useState('')
  const [expanded, expand] = useState(false)
  const [removed, remove] = useState<string[]>([])
  const info = useMemo(() => {
    const groups = new Map<string, Job[]>(),
      pending: Job[] = [],
      dupes: Job[] = []
    const excluded = new Set(ignored),
      discarded = new Set(removed)
    const keys = new Set(s.jobs.map(offerKey)),
      src = new Set(s.jobs.map((j) => j.sourceId).filter(Boolean))
    for (const j of jobs) {
      if (discarded.has(j.id)) continue
      if ((j.sourceId && src.has(j.sourceId)) || keys.has(offerKey(j))) {
        dupes.push(j)
        continue
      }
      if (j.sourceId) src.add(j.sourceId)
      if (j.review.length || jobError(j)) {
        pending.push(j)
        continue
      }
      keys.add(offerKey(j))
      const k = shiftKey(j)
      const a = groups.get(k) || []
      a.push(j)
      groups.set(k, a)
    }
    const sets = [...groups.values()],
      existing = new Set(s.jobs.map(shiftKey))
    const selected = sets.filter((g) => !excluded.has(g[0].id)).flat()
    const first = sets.map((g) => g[0])
    return {
      groups: sets,
      pending,
      dupes,
      selected,
      first,
      count: first.filter((j) => !excluded.has(j.id)).length,
      extras: sets.flatMap((g) => g.slice(1)),
      newCount: first.filter((j) => !existing.has(shiftKey(j))).length,
    }
  }, [jobs, s.jobs, ignored, removed])
  const edit = (job: Job) =>
    push(
      <EditJob
        job={job}
        onSave={(next) => {
          update(jobs.map((j) => (j.id === job.id ? next : j)))
          ignore(ignored.filter((x) => x !== job.id))
        }}
      />
    )
  const discard = (j: Job) =>
    push(
      <Confirm
        title="移除这条记录？"
        body="只从当前导入列表移除。原始 ZIP 不会更改。"
        onYes={() => remove([...removed, j.id])}
        ok="移除"
        danger
      />
    )
  const finish = () => {
    const addGroup = (j: Job) => (j.group || !group.trim() ? j : { ...j, group: group.trim() })
    const resolved = info.selected.map(addGroup)
    const keep = new Set([...resolved, ...info.pending].map((j) => j.id))
    const current = {
      ...s,
      pending: s.pending.filter(
        (j) => !keep.has(j.id) && (!pendingMode || !batch.jobs.some((b) => b.id === j.id))
      ),
    }
    const left = pendingMode
      ? jobs.filter(
          (j) =>
            !removed.includes(j.id) &&
            !resolved.some((t) => t.id === j.id) &&
            !info.dupes.some((t) => t.id === j.id)
        )
      : info.pending
    const result = mergeImports(current, resolved, left.map(addGroup))
    set(() => result.store)
    pop()
    go('home')
    if (resolved.length) {
      select(orderedDays(resolved.map((j) => j.day))[0])
    }
    toast(
      '新增 ' +
        result.added +
        ' 份兼职' +
        (result.alternatives ? '，合并 ' + result.alternatives + ' 个报价' : '') +
        (left.length ? '，' + left.length + ' 条待确认' : '')
    )
  }
  const n = info.dupes.length + info.extras.length
  const now = today()
  const item = (j: Job, pending: boolean, siblings: Job[] = [j]) => {
    const estimate = shiftPay(j)
    const showTotal =
      estimate.dayPay != null &&
      !j.review.some((t) =>
        /休息是否计薪|薪资待确认|核对多个时段|加班时间待确认|核对(?:计薪|休息)时长/.test(t)
      )
    return (
      <div key={j.id} className="import-item">
        {!pending && (
          <button
            aria-label={'选择' + j.title}
            aria-pressed={!ignored.includes(j.id)}
            className="check-outer"
            onClick={() => {
              const ids = siblings.map((j) => j.id)
              ignore(ignored.includes(j.id) ? ignored.filter((x) => !ids.includes(x)) : [...ignored, ...ids])
            }}
          >
            <span className={'check ' + (!ignored.includes(j.id) ? 'chosen' : '')}>
              {!ignored.includes(j.id) && <Check size={15} />}
            </span>
          </button>
        )}
        <button className="grow item-edit" onClick={() => edit(j)}>
          <div className="between">
            <b>{j.title}</b>
            <strong className="green import-pay">{showTotal ? shiftLabel(j, estimate) : labelPay(j)}</strong>
          </div>
          <div className="info-line">
            <span>
              {j.day ? shortDate(j.day, now) : '日期待确认'} ·{' '}
              <span className="import-time">{estimate.span != null ? timeLabel(j) : '时段待补充'}</span>
            </span>
            {estimate.span != null && <span className="import-time">{spanLabel(estimate.span)}</span>}
            {estimate.training && <span className="tag">培训日</span>}
            {j.day && j.day < now && <span className="tag date-past">早于今天</span>}
            {j.settlement !== '未注明' && <span className="tag">{j.settlement}</span>}
            {j.minDays > 1 && <span className="tag">连做 {j.minDays} 天</span>}
          </div>
          {(j.sender || j.deposit != null) && (
            <small className="fine">
              {[j.sender, j.deposit != null ? '押金 ' + money(j.deposit) : ''].filter(Boolean).join(' · ')}
            </small>
          )}
          {pending && (
            <span className="review-reason">
              <span>{j.review.join(' · ') || jobError(j)}</span>
              <ChevronRight size={16} />
            </span>
          )}
        </button>
        {pending ? (
          <button className="icon icon-faint" aria-label="移除记录" onClick={() => discard(j)}>
            <Trash2 size={16} />
          </button>
        ) : (
          <button className="icon icon-faint" aria-label="编辑岗位" onClick={() => edit(j)}>
            <PenLine size={16} />
          </button>
        )}
      </div>
    )
  }
  const hasWork = info.selected.length || info.pending.length || pendingMode
  return (
    <Page
      title={pendingMode ? '待确认的岗位' : '导入预览'}
      footer={
        <button className="btn primary" onClick={hasWork ? finish : () => pop()}>
          {info.count
            ? '导入 ' + info.count + ' 份兼职'
            : pendingMode
              ? '保存并返回'
              : info.pending.length
                ? '先保存待确认项'
                : '完成'}
        </button>
      }
    >
      {!pendingMode && (
        <div className="card overview">
          <div className="spread">
            <div className="square">
              <FileArchive />
            </div>
            <div className="grow">
              <h3>本机解析完成</h3>
              <small className="file-name">{batch.names.join('、')}</small>
            </div>
          </div>
          <div className="stats">
            <div>
              <b>{info.newCount}</b>可新增岗位
            </div>
            <div>
              <b>{n}</b>重复报价
            </div>
            <div>
              <b>{info.pending.length}</b>待确认
            </div>
          </div>
          {batch.count > 0 && (
            <small className="fine">
              共读取 {batch.count} 条消息
              {batch.skipped > 0
                ? '，略过 ' + batch.skipped + ' 条未识别为招聘的消息'
                : '，识别出 ' + batch.jobs.length + ' 条招聘'}
            </small>
          )}
        </div>
      )}
      {batch.errors.map((e, i) => (
        <Note key={i}>{e}</Note>
      ))}
      {info.groups.length > 0 && (
        <>
          <h3 className="section-title">
            可直接导入 <span>{info.groups.length}</span>
          </h3>
          {info.groups.length > PAGE_SIZE && (
            <div className="between">
              <small className="fine">全部页面已选 {info.count} 份</small>
              <button
                className="text-btn"
                onClick={() =>
                  ignore(info.count === info.groups.length ? info.groups.flat().map((j) => j.id) : [])
                }
              >
                {info.count === info.groups.length ? '取消全选' : '全选所有页'}
              </button>
            </div>
          )}
          <div className="card rows">
            <PagedRows items={info.groups}>{(g) => item(g[0], false, g)}</PagedRows>
          </div>
        </>
      )}
      {n > 0 && (
        <div className="card rows">
          <Row
            icon={<Files />}
            label={'合并 ' + info.extras.length + ' 条备选报价 · 跳过 ' + info.dupes.length + ' 条重复'}
            click={() => expand(!expanded)}
          />
          {expanded && (
            <PagedRows items={[...info.extras, ...info.dupes]}>
              {(j) => (
                <Row
                  key={j.id}
                  label={(j.sender || '发布人未注明') + ' · ' + j.title}
                  value={labelPay(j)}
                  click={() => edit(j)}
                />
              )}
            </PagedRows>
          )}
        </div>
      )}
      {info.pending.length > 0 && (
        <>
          <h3 className="section-title">
            待确认 <span className="orange">{info.pending.length}</span>
          </h3>
          <div className="card rows">
            <PagedRows items={info.pending}>{(j) => item(j, true)}</PagedRows>
          </div>
          <small className="fine">点岗位核对原文。暂时不确定的可先保存，之后从首页补充。</small>
        </>
      )}
      {!jobs.length && (
        <Empty
          title="没有识别到可用的岗位"
          icon={<FileArchive />}
          actions={
            <button
              className="btn outline"
              onClick={() => {
                pop()
                chooseZIP()
              }}
            >
              重新选择 ZIP
            </button>
          }
        >
          请选择包含招聘文字的微信聊天记录。
        </Empty>
      )}
      {jobs.some((j) => !j.group) && (
        <div className="card">
          <Input
            label="群名（原文未提供，可选填）"
            placeholder="只补充未注明来源的岗位"
            value={group}
            onChange={setGroup}
          />
        </div>
      )}
      {jobs.length > 0 && (
        <div className="card rows">
          <Row
            label="选择文字交给 AI"
            icon={<Sparkles />}
            value="发送前可编辑"
            click={() =>
              push(
                <AIPreview
                  jobs={jobs.filter((j) => !removed.includes(j.id))}
                  apply={(list) => update(jobs.map((j) => list.find((t) => j.id === t.id) || j))}
                />
              )
            }
          />
        </div>
      )}
      <div className="footnote">
        <LockKeyhole size={13} />
        未勾选发送的文字仅在本机处理
      </div>
    </Page>
  )
}
export function Pending() {
  const { s, push } = useApp()
  if (!s.pending.length) return null
  return (
    <button
      className="pending-link"
      onClick={() =>
        push(
          <ImportPage
            pendingMode
            batch={{ jobs: s.pending, names: [], errors: [], count: s.pending.length, skipped: 0 }}
          />
        )
      }
    >
      <FileArchive size={18} />
      <span>{s.pending.length} 条招聘待确认</span>
      <small>补全信息</small>
      <ChevronRight size={17} />
    </button>
  )
}
