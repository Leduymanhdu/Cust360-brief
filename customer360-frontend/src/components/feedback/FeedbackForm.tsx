import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { useI18n } from '../../i18n';
import type { BriefingSectionKey, FeedbackPayload, FeedbackType } from '../../types/api';
import styles from './FeedbackForm.module.css';

const MIN_DESCRIPTION = 10;

const FEEDBACK_TYPE_OPTIONS: { value: FeedbackType; labelKey: string }[] = [
  { value: 'INCORRECT_DATA', labelKey: 'feedback.type.INCORRECT_DATA' },
  { value: 'MISSING_DATA', labelKey: 'feedback.type.MISSING_DATA' },
  { value: 'CITATION_ISSUE', labelKey: 'feedback.type.CITATION_ISSUE' },
  { value: 'UI_BUG', labelKey: 'feedback.type.UI_BUG' },
  { value: 'OTHER', labelKey: 'feedback.type.OTHER' },
];

/** Ngữ cảnh cuộc họp + phần mà phản hồi gắn vào. */
export interface FeedbackContext {
  briefingId: string;
  accountName: string;
  sectionKey: BriefingSectionKey;
  sectionTitle: string;
}

export interface FeedbackFormProps {
  open: boolean;
  /** Cuộc họp (briefing) và phần đang được phản hồi. */
  context?: FeedbackContext;
  /** Các số hiệu trích dẫn có trong phần để người dùng liên kết (nếu có). */
  citationNumbers?: number[];
  onClose: () => void;
  /** Gửi phản hồi; lỗi ném ra => hiển thị trạng thái thất bại. */
  onSubmit: (payload: FeedbackPayload) => Promise<void>;
}

/**
 * Biểu mẫu phản hồi / báo cáo sự cố.
 * Gắn với cuộc họp (briefing) và phần cụ thể; có xác thực, trạng thái gửi,
 * thành công/thất bại, và chặn đóng khi còn nội dung chưa gửi.
 */
export function FeedbackForm({
  open,
  context,
  citationNumbers = [],
  onClose,
  onSubmit,
}: FeedbackFormProps) {
  const [type, setType] = useState<FeedbackType | ''>('');
  const [description, setDescription] = useState('');
  const [citation, setCitation] = useState('');
  const [errors, setErrors] = useState<{ type?: string; description?: string }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const formId = useId();
  const descriptionId = useId();
  const { t } = useI18n();

  // Đặt lại trạng thái mỗi khi mở biểu mẫu cho một phần khác.
  useEffect(() => {
    if (!open) return;
    setType('');
    setDescription('');
    setCitation('');
    setErrors({});
    setSubmitting(false);
    setSubmitError('');
    setSubmitted(false);
    setConfirmClose(false);
  }, [open, context?.briefingId, context?.sectionKey]);

  const dirty = type !== '' || description.trim() !== '' || citation !== '';

  const requestClose = () => {
    if (submitting) return;
    if (submitted || !dirty) {
      onClose();
      return;
    }
    setConfirmClose(true);
  };

  const validate = () => {
    const next: { type?: string; description?: string } = {};
    if (!type) next.type = t('feedback.error.type');
    if (description.trim().length < MIN_DESCRIPTION) {
      next.description = t('feedback.error.description', { min: MIN_DESCRIPTION });
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitError('');
    if (!context || !validate()) return;

    setSubmitting(true);
    try {
      await onSubmit({
        briefing_id: context.briefingId,
        section_key: context.sectionKey,
        feedback_type: type as FeedbackType,
        description: description.trim(),
        citation_number: citation ? Number(citation) : null,
      });
      setSubmitted(true);
    } catch (reason) {
      setSubmitError(reason instanceof Error ? reason.message : t('feedback.error.submit'));
    } finally {
      setSubmitting(false);
    }
  };

  const citationOptions = [
    { value: '', label: t('feedback.citation.none') },
    ...citationNumbers.map((number) => ({ value: String(number), label: t('feedback.citation.item', { number }) })),
  ];

  const footer = confirmClose ? (
    <>
      <Button variant="quiet" onClick={() => setConfirmClose(false)}>
        {t('feedback.action.continueEditing')}
      </Button>
      <Button variant="danger" onClick={onClose}>
        {t('feedback.action.discard')}
      </Button>
    </>
  ) : submitted ? (
    <Button onClick={onClose}>{t('feedback.action.close')}</Button>
  ) : (
    <>
      <Button variant="quiet" onClick={requestClose} disabled={submitting}>
        {t('feedback.action.cancel')}
      </Button>
      <Button type="submit" form={formId} loading={submitting}>
        {t('feedback.action.submit')}
      </Button>
    </>
  );

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title={t('feedback.title')}
      footer={footer}
      closeOnOverlayClick={!submitting}
      closeOnEscape={!submitting}
    >
      {!context ? (
        <Alert variant="warning" title={t('feedback.missingContext.title')}>
          {t('feedback.missingContext.body')}
        </Alert>
      ) : confirmClose ? (
        <Alert variant="warning" title={t('feedback.unsent.title')}>
          {t('feedback.unsent.body')}
        </Alert>
      ) : submitted ? (
        <Alert variant="success" title={t('feedback.submitted.title')}>
          {t('feedback.submitted.body', { section: context.sectionTitle })}
        </Alert>
      ) : (
        <form id={formId} className={styles.form} onSubmit={handleSubmit} noValidate>
          <dl className={styles.context}>
            <div className={styles.contextItem}>
              <dt>{t('feedback.context.meeting')}</dt>
              <dd>
                {context.accountName}
                <span className={styles.contextMeta}> · {context.briefingId}</span>
              </dd>
            </div>
            <div className={styles.contextItem}>
              <dt>{t('feedback.context.section')}</dt>
              <dd>{context.sectionTitle}</dd>
            </div>
          </dl>

          {submitError ? (
            <Alert variant="error" title={t('feedback.submitError.title')}>
              {submitError}
            </Alert>
          ) : null}

          <Select
            label={t('feedback.field.typeLabel')}
            required
            name="feedback_type"
            value={type}
            placeholder={t('feedback.field.typePlaceholder')}
            options={FEEDBACK_TYPE_OPTIONS.map((option) => ({ value: option.value, label: t(option.labelKey) }))}
            errorMessage={errors.type}
            onChange={(event) => setType(event.target.value as FeedbackType | '')}
          />

          <div className={styles.field}>
            <label className={styles.label} htmlFor={descriptionId}>
              {t('feedback.field.descriptionLabel')} <span className={styles.required}>*</span>
            </label>
            <textarea
              id={descriptionId}
              className={`${styles.textarea} ${errors.description ? styles.textareaError : ''}`}
              name="description"
              value={description}
              rows={5}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={`${descriptionId}-help`}
              placeholder={t('feedback.field.descriptionPlaceholder')}
              onChange={(event) => setDescription(event.target.value)}
            />
            {errors.description ? (
              <p id={`${descriptionId}-help`} className={styles.error} role="alert">
                {errors.description}
              </p>
            ) : (
              <p id={`${descriptionId}-help`} className={styles.helper}>
                {t('feedback.field.helper', { min: MIN_DESCRIPTION })}
              </p>
            )}
          </div>

          <Select
            label={t('feedback.field.citationLabel')}
            name="citation_number"
            value={citation}
            options={citationOptions}
            helperText={
              citationNumbers.length
                ? t('feedback.field.citationHelperWith')
                : t('feedback.field.citationHelperWithout')
            }
            disabled={!citationNumbers.length}
            onChange={(event) => setCitation(event.target.value)}
          />
        </form>
      )}
    </Modal>
  );
}

export default FeedbackForm;
