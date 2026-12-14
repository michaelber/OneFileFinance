import React, { useState, useRef, useEffect, useCallback } from 'react';

export type GridRowId = number | 'new';
export type GridFocusSource = 'mouse' | 'keyboard' | null;

export interface GridCell {
  id: GridRowId;
  col: number;
}

export interface UseEditableGridOptions {
  rowIds: number[];
  colCount: number;
  minCol?: number;
  hasNewRow?: boolean;
  newRowPosition?: 'top' | 'bottom';
  selectCols?: number[];
  enterBehavior?: 'next-row' | 'next-col';
  newRowAdvanceThroughCols?: boolean;
  newRowSubmitCol?: number;
  isNewRowFilled?: () => boolean;
  onCommitNewRow?: () => void;
  onCancelNewRow?: () => void;
  onCancelNewRecord?: (id: number) => void;
  onBeforeLeaveCell?: (e: React.KeyboardEvent, cell: GridCell) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

export function useEditableGrid({
  rowIds,
  colCount,
  minCol = 0,
  hasNewRow = false,
  newRowPosition = 'top',
  selectCols = [],
  enterBehavior = 'next-row',
  newRowAdvanceThroughCols = false,
  newRowSubmitCol,
  isNewRowFilled,
  onCommitNewRow,
  onCancelNewRow,
  onCancelNewRecord,
  onBeforeLeaveCell,
  inputRef,
}: UseEditableGridOptions) {
  const [activeCell, setActiveCell] = useState<GridCell | null>(null);
  const [focusSource, setFocusSource] = useState<GridFocusSource>(null);

  const prevActiveCellRef = useRef<GridCell | null>(null);
  const newRecordIdRef = useRef<number | null>(null);
  const idToFocusRef = useRef<{ id: number; col: number } | null>(null);

  const defaultNewSubmitCol = newRowSubmitCol ?? minCol;

  // Auto-select text when a cell becomes active via keyboard navigation
  useEffect(() => {
    if (activeCell && focusSource === 'keyboard') {
      const isSameCell =
        prevActiveCellRef.current?.id === activeCell.id &&
        prevActiveCellRef.current?.col === activeCell.col;

      if (isSameCell) return;

      prevActiveCellRef.current = activeCell;

      const timer = setTimeout(() => {
        if (inputRef?.current) {
          inputRef.current.focus();
          inputRef.current.select();
          return;
        }
        const activeElement = document.activeElement as HTMLInputElement | null;
        if (activeElement && activeElement.tagName === 'INPUT') {
          activeElement.select();
        }
      }, 50);
      return () => clearTimeout(timer);
    } else if (activeCell && focusSource === 'mouse') {
      prevActiveCellRef.current = activeCell;
    } else if (!activeCell) {
      prevActiveCellRef.current = null;
      setFocusSource(null);
    }
  }, [activeCell, focusSource, inputRef]);

  // Focus newly added record once it appears in Dexie live query results
  useEffect(() => {
    if (idToFocusRef.current && rowIds.includes(idToFocusRef.current.id)) {
      setFocusSource('keyboard');
      setActiveCell({ id: idToFocusRef.current.id, col: idToFocusRef.current.col });
      idToFocusRef.current = null;
    }
  }, [rowIds]);

  const handleCellClick = useCallback(
    (id: GridRowId | -2, colIndex: number) => {
      if (id === -2) {
        setActiveCell(null);
        return;
      }
      if (activeCell?.id === id && activeCell?.col === colIndex) return;
      newRecordIdRef.current = null;
      setFocusSource('mouse');
      setActiveCell({ id, col: colIndex });
    },
    [activeCell]
  );

  const clearActiveCell = useCallback(() => {
    setActiveCell(null);
  }, []);

  const focusRecordOnData = useCallback((id: number, col: number = minCol, isNewlyCreated: boolean = false) => {
    if (isNewlyCreated) {
      newRecordIdRef.current = id;
    }
    idToFocusRef.current = { id, col };
  }, [minCol]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent, id: GridRowId, colIndex: number) => {
      const target = e.target as HTMLInputElement;
      const rowIndex = id === 'new' ? -1 : rowIds.indexOf(id);
      const maxCol = colCount - 1;
      const filled = isNewRowFilled ? isNewRowFilled() : false;

      if (onBeforeLeaveCell && ['Tab', 'Enter', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
        onBeforeLeaveCell(e, { id, col: colIndex });
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (id === 'new') {
          if (newRowPosition === 'top') {
            if (filled) onCommitNewRow?.();
          } else if (rowIds.length > 0) {
            setFocusSource('keyboard');
            setActiveCell({ id: rowIds[rowIds.length - 1], col: colIndex });
          }
        } else {
          setFocusSource('keyboard');
          if (rowIndex > 0) {
            setActiveCell({ id: rowIds[rowIndex - 1], col: colIndex });
          } else if (hasNewRow && newRowPosition === 'top') {
            setActiveCell({ id: 'new', col: colIndex });
          }
        }
      } else if (e.key === 'ArrowDown') {
        if (id === 'new') {
          if (newRowPosition === 'top') {
            if (filled) {
              e.preventDefault();
              onCommitNewRow?.();
              setFocusSource('keyboard');
              setActiveCell({ id: 'new', col: defaultNewSubmitCol });
            } else if (rowIds.length > 0) {
              e.preventDefault();
              setFocusSource('keyboard');
              setActiveCell({ id: rowIds[0], col: colIndex });
            }
          } else {
            if (rowIds.length > 0) {
              e.preventDefault();
              setFocusSource('keyboard');
              setActiveCell({ id: rowIds[0], col: colIndex });
            }
          }
        } else if (rowIndex < rowIds.length - 1) {
          e.preventDefault();
          setFocusSource('keyboard');
          setActiveCell({ id: rowIds[rowIndex + 1], col: colIndex });
        } else if (hasNewRow && newRowPosition === 'bottom') {
          e.preventDefault();
          setFocusSource('keyboard');
          setActiveCell({ id: 'new', col: colIndex });
        }
      } else if (e.key === 'ArrowLeft') {
        const isSelectLike = selectCols.includes(colIndex) || (e.target as HTMLElement).tagName === 'SELECT';
        const isAtStart = target.selectionStart === 0 || target.selectionStart === null;

        if (isSelectLike || isAtStart) {
          if (colIndex > minCol) {
            e.preventDefault();
            setFocusSource('keyboard');
            setActiveCell({ id, col: colIndex - 1 });
          } else if (id !== 'new') {
            if (rowIndex > 0) {
              e.preventDefault();
              setFocusSource('keyboard');
              setActiveCell({ id: rowIds[rowIndex - 1], col: maxCol });
            } else if (hasNewRow && newRowPosition === 'top') {
              e.preventDefault();
              setFocusSource('keyboard');
              setActiveCell({ id: 'new', col: maxCol });
            }
          }
        }
      } else if (e.key === 'ArrowRight') {
        const isSelectLike = selectCols.includes(colIndex) || (e.target as HTMLElement).tagName === 'SELECT';
        const isAtEnd = target.selectionEnd === (target.value?.length || 0) || target.selectionEnd === null;

        if (isSelectLike || isAtEnd) {
          if (colIndex < maxCol) {
            e.preventDefault();
            setFocusSource('keyboard');
            setActiveCell({ id, col: colIndex + 1 });
          } else if (id !== 'new' && rowIndex < rowIds.length - 1) {
            e.preventDefault();
            setFocusSource('keyboard');
            setActiveCell({ id: rowIds[rowIndex + 1], col: minCol });
          } else if (id === 'new') {
            e.preventDefault();
            setFocusSource('keyboard');
            if (filled && onCommitNewRow) {
              onCommitNewRow();
              setActiveCell({ id: 'new', col: defaultNewSubmitCol });
            } else if (rowIds.length > 0 && newRowPosition === 'top') {
              setActiveCell({ id: rowIds[0], col: minCol });
            }
          }
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        newRecordIdRef.current = null;
        setFocusSource('keyboard');
        if (id === 'new') {
          if (newRowAdvanceThroughCols && colIndex < maxCol) {
            setActiveCell({ id: 'new', col: colIndex + 1 });
          } else {
            onCommitNewRow?.();
            if (newRowPosition === 'top') {
              setActiveCell({ id: 'new', col: defaultNewSubmitCol });
            }
          }
        } else if (enterBehavior === 'next-row') {
          if (rowIndex < rowIds.length - 1) {
            setActiveCell({ id: rowIds[rowIndex + 1], col: colIndex });
          } else if (hasNewRow) {
            setActiveCell({ id: 'new', col: colIndex });
          } else {
            setActiveCell(null);
          }
        } else {
          if (colIndex < maxCol) {
            setActiveCell({ id, col: colIndex + 1 });
          } else if (rowIndex < rowIds.length - 1) {
            setActiveCell({ id: rowIds[rowIndex + 1], col: minCol });
          } else {
            setActiveCell(null);
          }
        }
      } else if (e.key === 'Tab') {
        e.preventDefault();
        newRecordIdRef.current = null;
        setFocusSource('keyboard');
        if (e.shiftKey) {
          if (colIndex > minCol) {
            setActiveCell({ id, col: colIndex - 1 });
          } else if (id !== 'new') {
            if (rowIndex > 0) {
              setActiveCell({ id: rowIds[rowIndex - 1], col: maxCol });
            } else if (hasNewRow) {
              setActiveCell({ id: 'new', col: maxCol });
            } else {
              setActiveCell(null);
            }
          } else {
            setActiveCell(null);
          }
        } else {
          if (id === 'new') {
            if (colIndex < maxCol) {
              setActiveCell({ id: 'new', col: colIndex + 1 });
            } else if (newRowAdvanceThroughCols) {
              onCommitNewRow?.();
            } else if (filled) {
              onCommitNewRow?.();
              setActiveCell({ id: 'new', col: defaultNewSubmitCol });
            } else if (rowIds.length > 0 && newRowPosition === 'top') {
              setActiveCell({ id: rowIds[0], col: minCol });
            }
          } else {
            if (colIndex < maxCol) {
              setActiveCell({ id, col: colIndex + 1 });
            } else if (rowIndex < rowIds.length - 1) {
              setActiveCell({ id: rowIds[rowIndex + 1], col: minCol });
            } else {
              setActiveCell(null);
            }
          }
        }
      } else if (e.key === 'Escape') {
        if (id === 'new') {
          onCancelNewRow?.();
        } else if (typeof id === 'number' && newRecordIdRef.current === id) {
          onCancelNewRecord?.(id);
          newRecordIdRef.current = null;
        }
        setActiveCell(null);
      }
    },
    [
      rowIds,
      colCount,
      minCol,
      hasNewRow,
      newRowPosition,
      selectCols,
      enterBehavior,
      newRowAdvanceThroughCols,
      defaultNewSubmitCol,
      isNewRowFilled,
      onCommitNewRow,
      onCancelNewRow,
      onCancelNewRecord,
      onBeforeLeaveCell,
    ]
  );

  return {
    activeCell,
    setActiveCell,
    focusSource,
    setFocusSource,
    handleCellClick,
    clearActiveCell,
    handleKeyDown,
    focusRecordOnData,
  };
}
