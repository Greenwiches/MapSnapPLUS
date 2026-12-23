import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';

interface DraggableSheetProps {
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
  /** 折叠为底部“小尾巴”时展示的精简内容 */
  peekContent: ReactNode;
  /** 展开状态顶部头部内容 */
  header: ReactNode;
  children: ReactNode;
  /** 外层定位容器样式 */
  className?: string;
}

/**
 * 通用可下拉收起卡片：
 * - 按住顶部抓手区往下拖 > 48px（或点击收起按钮）收成底部小尾巴，露出完整地图视野；
 * - 往上拉 > 36px（或点击小尾巴）重新展开。
 */
export function DraggableSheet({
  collapsed,
  onCollapsedChange,
  peekContent,
  header,
  children,
  className = '',
}: DraggableSheetProps) {
  const [dragDeltaY, setDragDeltaY] = useState(0);
  const startYRef = useRef<number | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const movedRef = useRef(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // 若用户点击的是按钮或输入框，不抢占拖拽事件
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, a')) return;
    startYRef.current = e.clientY;
    pointerIdRef.current = e.pointerId;
    movedRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startYRef.current === null || pointerIdRef.current !== e.pointerId) return;
    const dy = e.clientY - startYRef.current;
    if (Math.abs(dy) > 4) movedRef.current = true;
    // 展开时只允许向下拖，折叠时允许向上拖带轻度阻尼
    if (!collapsed) {
      setDragDeltaY(dy > 0 ? Math.min(260, dy) : Math.max(-24, dy * 0.25));
    } else {
      setDragDeltaY(dy < 0 ? Math.max(-180, dy) : Math.min(20, dy * 0.25));
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startYRef.current === null || pointerIdRef.current !== e.pointerId) return;
    const dy = e.clientY - startYRef.current;
    startYRef.current = null;
    pointerIdRef.current = null;
    setDragDeltaY(0);

    if (!collapsed && dy > 48) {
      onCollapsedChange(true);
    } else if (collapsed && dy < -36) {
      onCollapsedChange(false);
    }
  };

  if (collapsed) {
    return (
      <div
        className={className}
        style={{
          transform: dragDeltaY !== 0 ? `translateY(${dragDeltaY}px)` : undefined,
          transition: dragDeltaY !== 0 ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onClick={() => {
            if (!movedRef.current) onCollapsedChange(false);
          }}
          className="atlas-surface rounded-[24px] px-4 py-2 cursor-pointer touch-none select-none"
        >
          <div className="flex justify-center pb-1.5">
            <span className="w-10 h-1 rounded-full bg-[#1c2420]/22" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex-1 min-w-0">{peekContent}</div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCollapsedChange(false);
              }}
              aria-label="展开卡片"
              className="atlas-press w-7 h-7 rounded-full bg-[#eae3d2] hover:bg-[#e0d7c3] text-[#1c2420] flex items-center justify-center shrink-0"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={className}
      style={{
        transform: dragDeltaY !== 0 ? `translateY(${dragDeltaY}px)` : undefined,
        transition: dragDeltaY !== 0 ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      <div className="atlas-surface rounded-[28px] overflow-hidden flex flex-col max-h-full">
        {/* 可按住下拉隐藏的抓手与头部 */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="bg-[#f6f2e9] border-b border-[#1c2420]/8 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <div className="flex items-center justify-center pt-2 pb-1 relative">
            <span className="w-10 h-1 rounded-full bg-[#1c2420]/20" />
            <button
              type="button"
              onClick={() => onCollapsedChange(true)}
              title="下拉收起以查看地图"
              aria-label="收起卡片"
              className="atlas-press absolute right-3 top-1.5 text-[10px] text-[#5f6862] hover:text-[#1c2420] inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full hover:bg-[#eae3d2]"
            >
              <ChevronDown className="w-3.5 h-3.5" />
              <span>收起</span>
            </button>
          </div>
          <div className="px-5 pt-0.5 pb-2.5">{header}</div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto thin-scroll bg-[#f6f2e9]">
          {children}
        </div>
      </div>
    </div>
  );
}
