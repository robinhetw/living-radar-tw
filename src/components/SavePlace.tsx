import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

type Props = {
  /** 目前顯示的名稱，新增時作為預設值。 */
  name: string;
  isSaved: boolean;
  /** 回傳是否成功；失敗時保留輸入的內容。 */
  onSave: (name: string) => boolean;
  onRemove: () => boolean;
};

export default function SavePlace({ name, isSaved, onSave, onRemove }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const openRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const wasOpen = useRef(false);

  // 展開後選取名稱方便直接改；收合後焦點回到按鈕。
  useEffect(() => {
    if (isOpen) inputRef.current?.select();
    else if (wasOpen.current) openRef.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const text = inputRef.current!.value.trim();
    if (text && onSave(text)) setIsOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) setIsOpen(false);
  }

  if (!isOpen) {
    return (
      <button ref={openRef} type="button" className="button" onClick={() => setIsOpen(true)}>
        {isSaved ? '★ 編輯常用' : '☆ 存為常用'}
      </button>
    );
  }
  return (
    <form className="save-place" onSubmit={submit} onKeyDown={handleKeyDown}>
      <label htmlFor="save-name">常用地點名稱</label>
      <input ref={inputRef} id="save-name" type="text" autoComplete="off" required maxLength={40} defaultValue={name} />
      <button type="submit" className="button">
        儲存
      </button>
      {isSaved && (
        <button type="button" className="button" onClick={() => onRemove() && setIsOpen(false)}>
          刪除
        </button>
      )}
      <button type="button" className="button" onClick={() => setIsOpen(false)}>
        取消
      </button>
    </form>
  );
}
