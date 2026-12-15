import { useEffect, useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import type { BriefingSectionKey, FeedbackPayload, FeedbackType } from '../../types/api';
import styles from './FeedbackForm.module.css';

const MIN_DESCRIPTION = 10;

const FEEDBACK_TYPE_OPTIONS: { value: FeedbackType; label: string }[] = [
  { value: 'INCORRECT_DATA', label: 'Dữ liệu sai / không chính xác' },
  { value: 'MISSING_DATA', label: 'Thiếu dữ liệu' },
  { value: 'CITATION_ISSUE', label: 'Vấn đề trích dẫn / nguồn' },
  { value: 'UI_BUG', label: 'Lỗi giao diện' },
  { value: 'OTHER', label: 'Khác' },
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
    if (!type) next.type = 'Vui lòng chọn loại phản hồi.';
    if (description.trim().length < MIN_DESCRIPTION) {
      next.description = `Vui lòng mô tả lỗi ít nhất ${MIN_DESCRIPTION} ký tự.`;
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
      setSubmitError(reason instanceof Error ? reason.message : 'Gửi phản hồi thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const citationOptions = [
    { value: '', label: 'Không liên kết trích dẫn' },
    ...citationNumbers.map((number) => ({ value: String(number), label: `Trích dẫn [${number}]` })),
  ];

  const footer = confirmClose ? (
    <>
      <Button variant="quiet" onClick={() => setConfirmClose(false)}>
        Tiếp tục chỉnh sửa
      </Button>
      <Button variant="danger" onClick={onClose}>
        Đóng &amp; hủy nội dung
      </Button>
    </>
  ) : submitted ? (
    <Button onClick={onClose}>Đóng</Button>
  ) : (
    <>
      <Button variant="quiet" onClick={requestClose} disabled={submitting}>
        Hủy
      </Button>
      <Button type="submit" form={formId} loading={submitting}>
        Gửi phản hồi
      </Button>
    </>
  );

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title="Gửi phản hồi"
      footer={footer}
      closeOnOverlayClick={!submitting}
      closeOnEscape={!submitting}
    >
      {!context ? (
        <Alert variant="warning" title="Thiếu ngữ cảnh">
          Không xác định được cuộc họp hoặc phần cần phản hồi.
        </Alert>
      ) : confirmClose ? (
        <Alert variant="warning" title="Nội dung chưa được gửi">
          Bạn có nội dung chưa gửi trong biểu mẫu. Nếu đóng bây giờ, nội dung sẽ bị hủy và không thể khôi phục.
        </Alert>
      ) : submitted ? (
        <Alert variant="success" title="Đã gửi phản hồi">
          Cảm ơn bạn. Phản hồi cho phần “{context.sectionTitle}” đã được ghi nhận và sẽ được xem xét.
        </Alert>
      ) : (
        <form id={formId} className={styles.form} onSubmit={handleSubmit} noValidate>
          <dl className={styles.context}>
            <div className={styles.contextItem}>
              <dt>Cuộc họp</dt>
              <dd>
                {context.accountName}
                <span className={styles.contextMeta}> · {context.briefingId}</span>
              </dd>
            </div>
            <div className={styles.contextItem}>
              <dt>Phần</dt>
              <dd>{context.sectionTitle}</dd>
            </div>
          </dl>

          {submitError ? (
            <Alert variant="error" title="Gửi phản hồi thất bại">
              {submitError}
            </Alert>
          ) : null}

          <Select
            label="Loại phản hồi"
            required
            name="feedback_type"
            value={type}
            placeholder="Chọn loại phản hồi"
            options={FEEDBACK_TYPE_OPTIONS}
            errorMessage={errors.type}
            onChange={(event) => setType(event.target.value as FeedbackType | '')}
          />

          <div className={styles.field}>
            <label className={styles.label} htmlFor={descriptionId}>
              Mô tả lỗi <span className={styles.required}>*</span>
            </label>
            <textarea
              id={descriptionId}
              className={`${styles.textarea} ${errors.description ? styles.textareaError : ''}`}
              name="description"
              value={description}
              rows={5}
              aria-invalid={errors.description ? true : undefined}
              aria-describedby={`${descriptionId}-help`}
              placeholder="Mô tả nội dung sai, thông tin còn thiếu hoặc sự cố bạn gặp phải…"
              onChange={(event) => setDescription(event.target.value)}
            />
            {errors.description ? (
              <p id={`${descriptionId}-help`} className={styles.error} role="alert">
                {errors.description}
              </p>
            ) : (
              <p id={`${descriptionId}-help`} className={styles.helper}>
                Tối thiểu {MIN_DESCRIPTION} ký tự.
              </p>
            )}
          </div>

          <Select
            label="Liên kết trích dẫn (nếu có)"
            name="citation_number"
            value={citation}
            options={citationOptions}
            helperText={
              citationNumbers.length
                ? 'Chọn trích dẫn trong phần nếu phản hồi liên quan tới nguồn cụ thể.'
                : 'Phần này không có trích dẫn để liên kết.'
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
