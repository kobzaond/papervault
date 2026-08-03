import {
  CheckCircleIcon,
  XCircleIcon,
  StarIcon as StarOutline,
  FlagIcon as FlagOutline,
} from '@heroicons/react/24/outline';
import {
  StarIcon as StarSolid,
  FlagIcon as FlagSolid,
} from '@heroicons/react/24/solid';
import { Paper } from '../types';

interface TableViewProps {
  papers: Paper[];
  onSelect: (paper: Paper) => void;
  onEdit: (paper: Paper) => void;
  onDelete: (id: number) => void;
  onToggleStar?: (paper: Paper) => void;
  onToggleFlag?: (paper: Paper) => void;
}

export default function TableView({
  papers,
  onSelect,
  onEdit,
  onDelete,
  onToggleStar,
  onToggleFlag,
}: TableViewProps) {
  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50">
              <th className="text-center px-2 py-3 font-medium text-gray-600 dark:text-gray-300 w-8">
                <StarOutline className="h-4 w-4 inline" />
              </th>
              <th className="text-center px-2 py-3 font-medium text-gray-600 dark:text-gray-300 w-8">
                <FlagOutline className="h-4 w-4 inline" />
              </th>
              <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-300">
                Title
              </th>
              <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-300">
                Service
              </th>
              <th className="text-left px-4 py-3 font-medium text-gray-600 dark:text-gray-300">
                Date
              </th>
              <th className="text-center px-4 py-3 font-medium text-gray-600 dark:text-gray-300">
                Summary
              </th>
              <th className="text-center px-4 py-3 font-medium text-gray-600 dark:text-gray-300">
                Notes
              </th>
              <th className="text-right px-4 py-3 font-medium text-gray-600 dark:text-gray-300">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
            {papers.map((paper) => (
              <tr
                key={paper.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/paper-id', String(paper.id));
                  e.dataTransfer.effectAllowed = 'copy';
                }}
                onClick={() => onSelect(paper)}
                className="hover:bg-gray-50 dark:hover:bg-gray-700/50 cursor-pointer transition-colors duration-150"
              >
                <td className="px-2 py-3 text-center">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleStar?.(paper);
                    }}
                    className="hover:scale-110 transition-transform"
                  >
                    {paper.starred ? (
                      <StarSolid className="h-4 w-4 text-amber-400" />
                    ) : (
                      <StarOutline className="h-4 w-4 text-gray-300 dark:text-gray-600 hover:text-amber-400" />
                    )}
                  </button>
                </td>
                <td className="px-2 py-3 text-center">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFlag?.(paper);
                    }}
                    className="hover:scale-110 transition-transform"
                  >
                    {paper.flagged ? (
                      <FlagSolid className="h-4 w-4 text-green-500" />
                    ) : (
                      <FlagOutline className="h-4 w-4 text-gray-300 dark:text-gray-600 hover:text-green-500" />
                    )}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    {paper.faviconUrl && (
                      <img
                        src={paper.faviconUrl}
                        alt=""
                        className="w-4 h-4 rounded flex-shrink-0"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    )}
                    <span className="font-medium text-gray-900 dark:text-white truncate max-w-xs">
                      {paper.title}
                    </span>
                    {paper.mininote && (
                      <span className="text-xs font-bold text-red-600 dark:text-red-400 truncate max-w-[120px]">
                        {paper.mininote}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className="badge">{paper.serviceName}</span>
                </td>
                <td className="px-4 py-3 text-gray-500 dark:text-gray-400 whitespace-nowrap">
                  {formatDate(paper.dateAdded)}
                </td>
                <td className="px-4 py-3 text-center">
                  {paper.summary ? (
                    <CheckCircleIcon className="h-5 w-5 text-green-500 inline" />
                  ) : (
                    <XCircleIcon className="h-5 w-5 text-gray-300 dark:text-gray-600 inline" />
                  )}
                </td>
                <td className="px-4 py-3 text-center">
                  {paper.notes ? (
                    <CheckCircleIcon className="h-5 w-5 text-green-500 inline" />
                  ) : (
                    <XCircleIcon className="h-5 w-5 text-gray-300 dark:text-gray-600 inline" />
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onEdit(paper);
                      }}
                      className="px-2 py-1 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-600 rounded transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(paper.id);
                      }}
                      className="px-2 py-1 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors"
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
