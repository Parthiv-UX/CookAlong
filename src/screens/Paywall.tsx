import React, { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Banner, Button, Card, Icon, IconButton, Pill, Txt } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { PLUS_PRICE } from '../config';
import { FREE_RECIPE_LIMIT, type AccountStatus } from '../lib/plan';
import { fetchMyPayments, fetchPayOptions, submitPayment, type MyPayment } from '../lib/payments';
import { buildUpiLink, cleanUtr, formatInr, isValidUtr, makeRef, noteFor, submitMessage, yearlySavings, type PayOption, type PayOptions, type PlanCode } from '../lib/upi';

type Row = { label: string; free: string | boolean; plus: string | boolean };
const ROWS: Row[] = [
  { label: 'Recipes kept on your phone', free: `${FREE_RECIPE_LIMIT} at a time`, plus: 'Unlimited' },
  { label: 'Recipes from videos with captions', free: true, plus: true },
  { label: 'Videos without captions (the AI watches)', free: false, plus: true },
  { label: 'Missing-ingredient workarounds', free: false, plus: true },
  { label: "Read the creator's description and comments", free: false, plus: true },
  { label: 'Recipes saved in the cloud, on every phone', free: false, plus: true },
  { label: 'Smart recipes per day', free: '3', plus: '40' },
];

const PLAN_TEXT: Record<PlanCode, { title: string; unit: string }> = {
  month: { title: 'Monthly', unit: '/ month' },
  founding: { title: 'Early supporter', unit: '/ month' },
  year: { title: 'Yearly', unit: '/ year' },
};

function Cell({ v, plus }: { v: string | boolean; plus?: boolean }) {
  if (typeof v === 'boolean') return <Icon name={v ? 'check' : 'minus'} size={18} color={v ? colors.basil : colors.inkFaint} />;
  return <Txt variant="caption" style={{ fontFamily: fonts.bold, color: plus ? colors.basil : colors.inkSoft, textAlign: 'center' }}>{v}</Txt>;
}

const dateText = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export function PaywallScreen({ status, onClose, onRefresh }: { status: AccountStatus; onClose: () => void; onRefresh: () => Promise<void> }) {
  const insets = useSafeAreaInsets();
  const [pay, setPay] = useState<PayOptions | null>(null);
  const [payments, setPayments] = useState<MyPayment[]>([]);
  const [plan, setPlan] = useState<PlanCode | null>(null);
  const [ref, setRef] = useState(() => makeRef());
  const [utr, setUtr] = useState('');
  const [busy, setBusy] = useState<'refresh' | 'submit' | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const isPlus = status.plan === 'paid';

  const load = useCallback(async () => {
    const [o, p] = await Promise.all([fetchPayOptions(), fetchMyPayments()]);
    setPay(o);
    setPayments(p);
    setPlan((cur) => cur ?? o.options.find((x) => x.plan === 'year')?.plan ?? o.options[0]?.plan ?? null);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setBusy('refresh');
    await onRefresh();
    await load();
    setBusy(null);
  };

  const chosen: PayOption | undefined = pay?.options.find((o) => o.plan === plan);

  const openUpi = async () => {
    if (!pay?.enabled || !chosen) return;
    setNote(null);
    const link = buildUpiLink({ upiId: pay.upiId!, payeeName: pay.payeeName!, amount: chosen.amount, note: noteFor(ref) });
    try {
      await Linking.openURL(link);
    } catch {
      setNote({ ok: false, text: 'No UPI app opened. Copy the UPI ID below and pay from your UPI app instead.' });
    }
  };

  const send = async () => {
    if (!chosen) return;
    const id = cleanUtr(utr);
    if (!isValidUtr(id)) return setNote(submitMessage('bad_utr'));
    setBusy('submit');
    const status2 = await submitPayment(chosen.plan, id, ref);
    setBusy(null);
    const m = submitMessage(status2);
    setNote(m);
    if (m.ok) {
      setUtr('');
      setRef(makeRef());
      void load();
      void onRefresh();
    }
  };

  const savings = pay?.enabled ? yearlySavings(pay.options) : undefined;
  const pendingCount = payments.filter((p) => p.status === 'pending').length;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40, paddingHorizontal: 20, alignItems: 'center' }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 520, gap: 16 }}>
          <View style={{ marginLeft: -10 }}>
            <IconButton name="x" label="Close" onPress={onClose} testID="close-paywall" />
          </View>

          <View style={{ alignItems: 'center', gap: 8 }}>
            <View style={styles.star}>
              <Icon name="star" size={28} color={colors.white} />
            </View>
            <Txt variant="hero" style={{ textAlign: 'center' }}>Cooking Assist Plus</Txt>
            <Txt variant="bodySoft" style={{ textAlign: 'center' }}>Every recipe, any video, on all your phones.</Txt>
            {isPlus ? <Pill label={status.expiresAt ? `Plus until ${dateText(status.expiresAt)}` : 'You are on Plus'} tone="basil" icon="check-circle" /> : null}
          </View>

          <Card style={{ gap: 0, padding: 0, overflow: 'hidden' }}>
            <View style={[styles.row, { backgroundColor: colors.bg }]}>
              <View style={{ flex: 1 }} />
              <Txt variant="label" style={styles.col}>Free</Txt>
              <Txt variant="label" style={[styles.col, { color: colors.tomato }]}>Plus</Txt>
            </View>
            {ROWS.map((r, i) => (
              <View key={r.label} style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: colors.line }]}>
                <Txt variant="bodySoft" style={{ flex: 1, color: colors.ink }}>{r.label}</Txt>
                <View style={styles.col}><Cell v={r.free} /></View>
                <View style={styles.col}><Cell v={r.plus} plus /></View>
              </View>
            ))}
          </Card>

          {pendingCount > 0 ? (
            <Banner tone="saffron" icon="clock" title="We are checking your payment">
              We confirm each payment by hand, so it can take a little while. Your plan switches on as soon as it is confirmed.
            </Banner>
          ) : null}

          {!pay ? (
            <Txt variant="caption" style={{ textAlign: 'center' }}>Loading prices…</Txt>
          ) : !pay.enabled ? (
            <>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <PriceCard selected title="Yearly" price={PLUS_PRICE.yearly} unit="/ year" note="About ₹67 a month." badge="Save 33%" />
                <PriceCard selected={false} title="Monthly" price={PLUS_PRICE.monthly} unit="/ month" note="Pay month by month." />
              </View>
              <Banner tone="saffron" icon="clock" title="Plus is opening soon">
                Payments are being set up. Everything on the free plan keeps working in the meantime.
              </Banner>
            </>
          ) : (
            <>
              <Txt variant="label">{isPlus ? 'Renew or extend Plus' : '1. Pick a plan'}</Txt>
              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
                {pay.options.map((o) => (
                  <PriceCard
                    key={o.plan}
                    selected={plan === o.plan}
                    onPress={() => setPlan(o.plan)}
                    title={PLAN_TEXT[o.plan].title}
                    price={formatInr(o.amount)}
                    unit={PLAN_TEXT[o.plan].unit}
                    note={o.plan === 'founding' ? 'Your price stays the same for life.' : o.plan === 'year' ? `About ${formatInr(Math.round(o.amount / 12))} a month.` : 'Pay again each month.'}
                    badge={o.plan === 'year' && savings ? `Save ${savings}%` : o.plan === 'founding' ? 'Limited' : undefined}
                  />
                ))}
              </View>
              <Txt variant="caption" style={{ textAlign: 'center' }}>No automatic renewal. When your time ends you simply pay again.</Txt>

              <Txt variant="label">2. Pay with UPI</Txt>
              <Button testID="pay-upi" label={chosen ? `Pay ${formatInr(chosen.amount)} with UPI` : 'Pay with UPI'} icon="smartphone" disabled={!chosen} onPress={openUpi} />
              <Card style={{ gap: 6 }}>
                <Txt variant="caption">Or pay from any UPI app to:</Txt>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Txt variant="body" selectable style={{ fontFamily: fonts.bold, flex: 1 }}>{pay.upiId}</Txt>
                  <Button label="Copy" icon="copy" variant="secondary" small onPress={async () => { await Clipboard.setStringAsync(pay.upiId!); setNote({ ok: true, text: 'UPI ID copied.' }); }} />
                </View>
                <Txt variant="caption">Name: {pay.payeeName}. Please type <Txt variant="caption" style={{ fontFamily: fonts.bold, color: colors.ink }}>{noteFor(ref)}</Txt> in the payment note so we can match it.</Txt>
              </Card>

              <Txt variant="label">3. Tell us you paid</Txt>
              <View style={styles.field}>
                <Icon name="hash" size={18} color={colors.inkFaint} />
                <TextInput testID="utr" value={utr} onChangeText={setUtr} placeholder="UPI transaction ID (12+ letters and numbers)" placeholderTextColor={colors.inkFaint} autoCapitalize="characters" autoCorrect={false} style={styles.input} />
              </View>
              <Button testID="submit-payment" label="I have paid" icon="check" variant="basil" loading={busy === 'submit'} disabled={!chosen || utr.trim().length < 6} onPress={send} />
              {note ? <Banner tone={note.ok ? 'basil' : 'tomato'} icon={note.ok ? 'check-circle' : 'alert-circle'}>{note.text}</Banner> : null}
            </>
          )}

          {payments.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Txt variant="label">Your payments</Txt>
              {payments.map((p) => (
                <View key={p.id} style={styles.pay}>
                  <View style={{ flex: 1 }}>
                    <Txt variant="body" style={{ fontFamily: fonts.bold }}>{PLAN_TEXT[p.plan].title}: {formatInr(p.amount_inr)}</Txt>
                    <Txt variant="caption">{dateText(p.created_at)}</Txt>
                  </View>
                  <Pill label={p.status === 'approved' ? 'Confirmed' : p.status === 'rejected' ? 'Not received' : 'Checking'} tone={p.status === 'approved' ? 'basil' : p.status === 'rejected' ? 'tomato' : 'saffron'} />
                </View>
              ))}
            </View>
          ) : null}

          <Button label="Refresh my plan" variant="secondary" small icon="refresh-cw" loading={busy === 'refresh'} onPress={refresh} />
          {isPlus ? <Button label="Done" icon="check" onPress={onClose} /> : null}

          <Txt variant="caption" style={{ textAlign: 'center', color: colors.inkFaint }}>
            Plus pays for cloud storage and the smart features, which cost money to run.
          </Txt>
        </View>
      </ScrollView>
    </View>
  );
}

function PriceCard({ selected, onPress, title, price, unit, note, badge }: { selected: boolean; onPress?: () => void; title: string; price: string; unit: string; note: string; badge?: string }) {
  return (
    <Pressable style={[styles.price, selected && styles.priceOn]} accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress} disabled={!onPress}>
      {badge ? <Pill label={badge} tone="basil" /> : <View style={{ height: 24 }} />}
      <Txt variant="label">{title}</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
        <Txt variant="h1">{price}</Txt>
        <Txt variant="caption">{unit}</Txt>
      </View>
      <Txt variant="caption">{note}</Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  star: { width: 60, height: 60, borderRadius: 20, backgroundColor: colors.saffron, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  col: { width: 74, alignItems: 'center', textAlign: 'center' },
  price: { flexGrow: 1, flexBasis: '45%', minWidth: 150, backgroundColor: colors.card, borderRadius: radius.container, borderWidth: 2, borderColor: colors.line, padding: 14, gap: 4 },
  priceOn: { borderColor: colors.tomato, backgroundColor: colors.tomatoTint },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.card, borderWidth: 1.5, borderColor: colors.line, paddingHorizontal: 14, minHeight: 52 },
  input: { flex: 1, fontFamily: fonts.body, fontSize: 16, color: colors.ink, paddingVertical: 10, outlineStyle: 'none' } as never,
  pay: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderRadius: radius.card, borderWidth: 1, borderColor: colors.line, padding: 12 },
});
