import { Job, money, minutes, validTime } from './domain'

// The shift itself does not depend on a known address, calendar date or commute.
export function shiftSpan(j: Pick<Job, 'start' | 'end'>) {
  if (!validTime(j.start) || !validTime(j.end) || j.start === j.end) return undefined
  return (minutes(j.end) - minutes(j.start) + 1440) % 1440
}

export const cents = (n: number) => Math.sign(n) * Math.round(Math.abs(n) * 100 * (1 + Number.EPSILON))

// Keep the unit rate, regular shift and selected day's pay distinct. The listing
// date of a multi-day job is its first day, which may be paid at a training rate.
export function shiftPay(j: Job) {
  const span = shiftSpan(j)
  const paid = span == null ? 0 : span - j.rest
  const grossFor = (amount?: number) => {
    if (amount == null || !Number.isFinite(amount) || amount < 0) return undefined
    if (j.unit === '时') {
      if (paid <= 0 || j.rest < 0 || !Number.isInteger(paid)) return undefined
      return Math.round((cents(amount) * paid) / 60) / 100
    }
    if (j.unit === '天' || j.unit === '次') return cents(amount) / 100
  }
  const gross = grossFor(j.amount)
  const grossMax = j.amountMax != null ? grossFor(j.amountMax) : undefined
  const training = !!j.trainingDays && j.minDays > 1
  const dayPay = training ? j.trainingPay : gross
  const dayMax = training ? undefined : grossMax
  const dayFloor = !training && j.minimumPay
  return { span, paid, gross, grossMax, dayPay, dayMax, dayFloor, training }
}

export function moneyBand(low: number | undefined, high?: number, floor?: boolean) {
  if (low == null) return '待确认'
  if (high != null && high > low) return money(low) + '–' + money(high).slice(1)
  return money(low) + (floor ? '起' : '')
}

export function shiftLabel(j: Job, pay = shiftPay(j)) {
  if (pay.dayPay != null) return moneyBand(pay.dayPay, pay.dayMax, pay.dayFloor)
  if (j.amount != null && j.unit === '件') return '计件待定'
  if (j.amount != null && j.unit === '月') return '月薪待折算'
  return '待确认'
}

export function timeLabel(j: Pick<Job, 'start' | 'end'>) {
  return shiftSpan(j) == null ? '时间待确认' : j.start + '–' + (j.end < j.start ? '次日 ' : '') + j.end
}

export function spanLabel(span?: number) {
  if (span == null) return '时长待确认'
  const h = Math.floor(span / 60),
    m = span % 60
  return (h ? h + '小时' : '') + (m ? m + (h ? '分' : '分钟') : '')
}
