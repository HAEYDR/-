import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CreditCard,
  Loader2,
  MessageSquare,
  QrCode,
  Search,
  Send,
  Shield,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { getGymPaymentStatusLabel } from '../../core/gym/cashPayments';
import { getRecommendedMethodLabel } from '../../core/payments/gymPaymentConfig';
import {
  markConversationRead,
  sendConversationMessage,
  subscribeToConversationMessages,
  subscribeToGymConversations,
} from '../../core/services/gymService';
import type {
  GymConversationMessageRecord,
  GymConversationRecord,
  GymPaymentRecord,
  RecommendedPaymentMethod,
  UserProfileRecord,
} from '../../types/auth';
import { Button } from '../ui/Button';
import { Surface } from '../ui/Surface';

interface GymConversationPanelProps {
  mode: 'member' | 'owner';
  actor: UserProfileRecord;
  gymId: string;
  gymName?: string;
  ownerUid?: string;
  /** Latest payment records (member sees own; owner sees gym's) to surface current status cleanly. */
  payments: GymPaymentRecord[];
  /** Optional callback when member taps a recommended method pill inside a reply. */
  onJumpToPaymentMethod?: (method: RecommendedPaymentMethod) => void;
  /** Optional member UID preselected by owner. */
  initialMemberUid?: string | null;
  /** Optional unread count change emitter for badges. */
  onUnreadCountChange?: (count: number) => void;
}

function formatMessageTime(value: unknown, locale: 'ar' | 'en'): string {
  if (!value) return '';
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '';
  return date.toLocaleString(locale === 'ar' ? 'ar-IQ' : 'en-GB', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function MethodIcon({ method }: { method: RecommendedPaymentMethod }) {
  if (method === 'qr') return <QrCode className="h-3.5 w-3.5" aria-hidden="true" />;
  if (method === 'qi_card') return <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />;
  return <Banknote className="h-3.5 w-3.5" aria-hidden="true" />;
}

export function GymConversationPanel({
  mode,
  actor,
  gymId,
  gymName,
  ownerUid,
  payments,
  onJumpToPaymentMethod,
  initialMemberUid,
  onUnreadCountChange,
}: GymConversationPanelProps) {
  const { locale, dir } = useApp();
  const isAr = locale === 'ar';

  const [conversations, setConversations] = useState<GymConversationRecord[]>([]);
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(
    mode === 'member' ? actor.uid : (initialMemberUid ?? null),
  );
  const [messages, setMessages] = useState<GymConversationMessageRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [composerText, setComposerText] = useState('');
  const [recommendedMethod, setRecommendedMethod] = useState<RecommendedPaymentMethod | ''>('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mode === 'owner' && initialMemberUid) {
      setSelectedMemberUid(initialMemberUid);
    }
  }, [mode, initialMemberUid]);

  // Owner subscribes to all conversations in their own gym.
  useEffect(() => {
    if (mode !== 'owner' || !gymId) return;
    const unsub = subscribeToGymConversations(gymId, (items) => {
      setConversations(items);
      const totalUnread = items.reduce((sum, c) => sum + (c.unreadByOwner || 0), 0);
      onUnreadCountChange?.(totalUnread);
    });
    return () => unsub();
  }, [mode, gymId, onUnreadCountChange]);

  const activeMemberUid = mode === 'member' ? actor.uid : selectedMemberUid;

  // Subscribe to messages for the active thread.
  useEffect(() => {
    if (!gymId || !activeMemberUid) {
      setMessages([]);
      return;
    }
    const unsub = subscribeToConversationMessages(gymId, activeMemberUid, (items) => {
      setMessages(items);
    });
    markConversationRead(gymId, activeMemberUid, actor.role).catch(() => {});
    return () => unsub();
  }, [gymId, activeMemberUid, actor.role]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.memberUid === activeMemberUid) ?? null,
    [conversations, activeMemberUid],
  );

  const activeMemberPayment = useMemo(() => {
    if (!activeMemberUid) return null;
    const matching = payments.filter((p) => p.memberId === activeMemberUid);
    return matching[0] ?? null;
  }, [payments, activeMemberUid]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.memberName.toLowerCase().includes(q) ||
        c.lastMessageText.toLowerCase().includes(q),
    );
  }, [conversations, searchQuery]);

  const handleSend = async (textOverride?: string) => {
    const body = (textOverride ?? composerText).trim();
    if (!body || !activeMemberUid || sending) return;
    setSending(true);
    setError(null);
    try {
      const targetMemberName =
        mode === 'member'
          ? actor.displayName
          : (activeConversation?.memberName || activeMemberPayment?.memberName || 'Member');
      await sendConversationMessage(actor, gymId, activeMemberUid, targetMemberName, body, {
        recommendedMethod: mode === 'owner' && recommendedMethod ? recommendedMethod : undefined,
        relatedPaymentId: activeMemberPayment?.id,
        recipientUid: mode === 'member' ? ownerUid : activeMemberUid,
      });
      setComposerText('');
      setRecommendedMethod('');
    } catch {
      setError(
        isAr
          ? 'تعذّر إرسال الرسالة. يرجى المحاولة مجدداً.'
          : 'Could not send message. Please try again.',
      );
    } finally {
      setSending(false);
    }
  };

  const quickPrompts = isAr
    ? [
        'كم مبلغ الاشتراك الشهري وطريقة التفعيل؟',
        'كيف يمكنني الدفع عبر رمز QR؟',
        'أرغب بالدفع نقداً داخل الصالة.',
      ]
    : [
        'What is the subscription fee and how do I activate?',
        'How can I pay via QR code?',
        'I would like to pay cash at the gym.',
      ];

  const renderMessageThread = () => {
    if (!activeMemberUid) {
      return (
        <div className="flex h-full min-h-[320px] flex-col items-center justify-center p-6 text-center text-[#596460] dark:text-[#9CA8A3]">
          <MessageSquare className="mb-3 h-10 w-10 opacity-40" aria-hidden="true" />
          <p className="text-sm font-medium">
            {isAr ? 'اختر محادثة لعرض الرسائل والرد على العضو.' : 'Select a conversation to read and reply.'}
          </p>
        </div>
      );
    }

    const threadTitle =
      mode === 'member'
        ? (gymName ? `${isAr ? 'إدارة' : 'Management'} — ${gymName}` : (isAr ? 'محادثة مع إدارة الصالة' : 'Chat with Gym Management'))
        : (activeConversation?.memberName || activeMemberPayment?.memberName || (isAr ? 'عضو الصالة' : 'Gym Member'));

    return (
      <div className="flex h-full min-h-[420px] flex-col">
        {/* Thread header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E3E6E8] px-4 py-3 dark:border-[#232F29]">
          <div className="flex items-center gap-2.5 min-w-0">
            {mode === 'owner' ? (
              <button
                type="button"
                onClick={() => setSelectedMemberUid(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#596460] hover:bg-[#EFF1F2] lg:hidden cursor-pointer dark:text-[#9CA8A3] dark:hover:bg-[#18211D]"
                aria-label={isAr ? 'العودة للقائمة' : 'Back to threads'}
              >
                {dir === 'rtl' ? <ArrowRight className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
              </button>
            ) : null}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
                {threadTitle}
              </h3>
              <p className="flex items-center gap-1 text-[11px] text-[#596460] dark:text-[#9CA8A3]">
                <Shield className="h-3 w-3 text-[#064E3B] dark:text-emerald-400" aria-hidden="true" />
                {isAr ? 'محادثة خاصة وآمنة' : 'Private secure conversation'}
              </p>
            </div>
          </div>

          {activeMemberPayment ? (
            <span
              className={[
                'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold',
                activeMemberPayment.status === 'approved'
                  ? 'border-emerald-200 bg-emerald-50 text-[#064E3B] dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : activeMemberPayment.status === 'rejected'
                    ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
              ].join(' ')}
            >
              {activeMemberPayment.planName} ·{' '}
              {getGymPaymentStatusLabel(activeMemberPayment.status, activeMemberPayment.method, locale)}
            </span>
          ) : null}
        </div>

        {/* Messages body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 max-h-[460px] bg-[#F8F9FA]/50 dark:bg-[#0B100E]/60">
          {messages.length === 0 ? (
            <div className="space-y-3 py-6 text-center">
              <p className="text-sm text-[#596460] dark:text-[#9CA8A3]">
                {isAr
                  ? 'لا توجد رسائل بعد. ابدأ المحادثة للاستفسار عن الاشتراك أو طريقة الدفع.'
                  : 'No messages yet. Start a conversation to ask about subscriptions or payment methods.'}
              </p>
              {mode === 'member' ? (
                <div className="flex flex-wrap justify-center gap-2">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="rounded-xl border border-[#CBD2D6] bg-white px-3 py-1.5 text-xs font-medium text-[#0B120F] transition-colors hover:border-[#064E3B] hover:bg-emerald-50 cursor-pointer dark:border-[#2A3831] dark:bg-[#121916] dark:text-[#F4F7F5] dark:hover:bg-emerald-950/30"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderUid === actor.uid;
              return (
                <div
                  key={msg.id}
                  className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={[
                      'max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 text-sm shadow-xs space-y-1.5',
                      isMine
                        ? 'bg-[#064E3B] text-white'
                        : 'border border-[#E3E6E8] bg-white text-[#0B120F] dark:border-[#232F29] dark:bg-[#161F1B] dark:text-[#F4F7F5]',
                    ].join(' ')}
                  >
                    <p className={`text-[11px] font-semibold ${isMine ? 'text-emerald-100' : 'text-[#596460] dark:text-[#9CA8A3]'}`}>
                      {msg.senderName}
                    </p>
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.body}</p>
                    {msg.recommendedMethod ? (
                      <div className="pt-1">
                        {mode === 'member' && onJumpToPaymentMethod ? (
                          <button
                            type="button"
                            onClick={() => onJumpToPaymentMethod(msg.recommendedMethod!)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#064E3B] hover:bg-emerald-100 cursor-pointer dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          >
                            <MethodIcon method={msg.recommendedMethod} />
                            <span>
                              {isAr ? 'الدفع الآن عبر:' : 'Pay now via:'}{' '}
                              {getRecommendedMethodLabel(msg.recommendedMethod, locale)}
                            </span>
                          </button>
                        ) : (
                          <span
                            className={[
                              'inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-semibold',
                              isMine
                                ? 'bg-white/15 text-white'
                                : 'bg-emerald-50 text-[#064E3B] dark:bg-emerald-950/50 dark:text-emerald-300',
                            ].join(' ')}
                          >
                            <MethodIcon method={msg.recommendedMethod} />
                            {getRecommendedMethodLabel(msg.recommendedMethod, locale)}
                          </span>
                        )}
                      </div>
                    ) : null}
                    <p className={`text-[10px] ${isMine ? 'text-emerald-200' : 'text-[#788480] dark:text-[#86948E]'}`}>
                      {formatMessageTime(msg.createdAt, locale)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Composer */}
        <div className="border-t border-[#E3E6E8] p-3 space-y-2.5 dark:border-[#232F29]">
          {error ? (
            <p className="text-xs font-medium text-red-700 dark:text-red-300">{error}</p>
          ) : null}

          {mode === 'owner' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#596460] dark:text-[#9CA8A3]">
                {isAr ? 'توجيه العضو لطريقة دفع:' : 'Recommend payment method:'}
              </span>
              {(['qr', 'qi_card', 'cash_in_gym'] as const).map((methodId) => {
                const active = recommendedMethod === methodId;
                return (
                  <button
                    key={methodId}
                    type="button"
                    onClick={() => setRecommendedMethod(active ? '' : methodId)}
                    className={[
                      'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                      active
                        ? 'border-[#064E3B] bg-[#064E3B] text-white'
                        : 'border-[#CBD2D6] bg-white text-[#3F4A46] hover:bg-[#EFF1F2] dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#C7D0CC]',
                    ].join(' ')}
                  >
                    <MethodIcon method={methodId} />
                    {getRecommendedMethodLabel(methodId, locale)}
                  </button>
                );
              })}
            </div>
          ) : null}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-end gap-2"
          >
            <textarea
              rows={2}
              maxLength={1000}
              value={composerText}
              onChange={(e) => setComposerText(e.target.value)}
              placeholder={
                isAr ? 'اكتب رسالتك هنا...' : 'Write your message here...'
              }
              className="flex-1 resize-none rounded-xl border border-[#CBD2D6] bg-white px-3.5 py-2 text-sm text-[#0B120F] placeholder:text-[#788480] focus:border-[#064E3B] focus:outline-none dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]"
            />
            <Button type="submit" disabled={sending || !composerText.trim()} className="h-11 shrink-0">
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{isAr ? 'إرسال' : 'Send'}</span>
            </Button>
          </form>
        </div>
      </div>
    );
  };

  if (mode === 'member') {
    return (
      <Surface padded={false} className="overflow-hidden">
        {renderMessageThread()}
      </Surface>
    );
  }

  return (
    <Surface padded={false} className="overflow-hidden">
      <div className="grid lg:grid-cols-[300px_1fr] min-h-[480px]">
        {/* Thread list */}
        <aside
          className={[
            'border-e border-[#E3E6E8] dark:border-[#232F29] flex flex-col',
            selectedMemberUid ? 'hidden lg:flex' : 'flex',
          ].join(' ')}
        >
          <div className="border-b border-[#E3E6E8] p-3 space-y-2.5 dark:border-[#232F29]">
            <h2 className="text-sm font-bold text-[#0B120F] dark:text-[#F4F7F5]">
              {isAr ? 'محادثات الأعضاء' : 'Member Conversations'}
            </h2>
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#788480]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'بحث باسم العضو...' : 'Search member...'}
                className="h-9 w-full rounded-lg border border-[#CBD2D6] bg-white ps-9 pe-3 text-xs text-[#0B120F] focus:border-[#064E3B] focus:outline-none dark:border-[#2A3831] dark:bg-[#0D1311] dark:text-[#F4F7F5]"
              />
            </div>
          </div>

          <div className="flex-1 divide-y divide-[#E3E6E8] overflow-y-auto max-h-[440px] dark:divide-[#232F29]">
            {filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#596460] dark:text-[#9CA8A3]">
                {isAr
                  ? 'لا توجد رسائل من الأعضاء حتى الآن.'
                  : 'No member messages yet.'}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.memberUid === activeMemberUid;
                const hasUnread = (conv.unreadByOwner || 0) > 0;
                return (
                  <button
                    key={conv.memberUid}
                    type="button"
                    onClick={() => setSelectedMemberUid(conv.memberUid)}
                    className={[
                      'w-full px-3.5 py-3 text-start transition-colors cursor-pointer space-y-1',
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-950/30'
                        : 'hover:bg-[#F8F9FA] dark:hover:bg-[#18211D]',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-[#0B120F] dark:text-[#F4F7F5]">
                        {conv.memberName}
                      </span>
                      {hasUnread ? (
                        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-md bg-[#064E3B] px-1.5 text-[11px] font-bold text-white">
                          {conv.unreadByOwner}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-[#596460] dark:text-[#9CA8A3]">
                      {conv.lastMessageText}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Active thread */}
        <div className={selectedMemberUid ? 'block' : 'hidden lg:block'}>
          {renderMessageThread()}
        </div>
      </div>
    </Surface>
  );
}
