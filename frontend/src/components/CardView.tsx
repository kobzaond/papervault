import { useState, useRef, useEffect } from 'react';
import { Paper } from '../types';
import PaperCard from './PaperCard';

interface CardViewProps {
  papers: Paper[];
  onSelect: (paper: Paper) => void;
  onEdit: (paper: Paper) => void;
  onDelete: (id: number) => void;
  onOpenLink: (url: string) => void;
  onAddToCollection?: (paper: Paper) => void;
  onToggleStar?: (paper: Paper) => void;
  onToggleFlag?: (paper: Paper) => void;
  onUpdateMininote?: (paper: Paper, mininote: string) => void;
}

export default function CardView({
  papers,
  onSelect,
  onEdit,
  onDelete,
  onOpenLink,
  onAddToCollection,
  onToggleStar,
  onToggleFlag,
  onUpdateMininote,
}: CardViewProps) {
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [cols, setCols] = useState(3);
  const gridRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const updateCols = () => {
      if (!gridRef.current) return;
      const width = gridRef.current.offsetWidth;
      if (width >= 1024) setCols(3);
      else if (width >= 768) setCols(2);
      else setCols(1);
    };
    updateCols();
    const observer = new ResizeObserver(updateCols);
    if (gridRef.current) observer.observe(gridRef.current);
    return () => observer.disconnect();
  }, []);

  const getRow = (index: number) => Math.floor(index / cols);

  const handleCardClick = (index: number) => {
    const row = getRow(index);
    if (expandedRow === row) {
      setExpandedRow(null);
    } else {
      setExpandedRow(row);
    }
  };

  return (
    <div ref={gridRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {papers.map((paper, index) => (
        <PaperCard
          key={paper.id}
          paper={paper}
          isExpanded={expandedRow === getRow(index)}
          onCardClick={() => handleCardClick(index)}
          onDoubleClick={() => onSelect(paper)}
          onSelect={onSelect}
          onEdit={onEdit}
          onDelete={onDelete}
          onOpenLink={onOpenLink}
          onAddToCollection={onAddToCollection}
          onToggleStar={onToggleStar}
          onToggleFlag={onToggleFlag}
          onUpdateMininote={onUpdateMininote}
        />
      ))}
    </div>
  );
}
