import { useState, useRef, useEffect } from 'react';
import {
  MagnifyingGlassIcon,
  PlusIcon,
  Cog6ToothIcon,
  TableCellsIcon,
  Squares2X2Icon,
  SparklesIcon,
  FunnelIcon,
  XMarkIcon,
  CommandLineIcon,
} from '@heroicons/react/24/outline';
import { SortOption, ViewMode, SearchMode } from '../types';

interface CollectionOption {
  id: number;
  name: string;
}

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  serviceFilter: string;
  onServiceFilterChange: (service: string) => void;
  services: string[];
  sortOption: SortOption;
  onSortChange: (sort: SortOption) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  searchMode: SearchMode;
  onSearchModeChange: (mode: SearchMode) => void;
  semanticAvailable: boolean;
  dateFrom: string;
  dateTo: string;
  onDateFromChange: (date: string) => void;
  onDateToChange: (date: string) => void;
  collectionFilter: string;
  onCollectionFilterChange: (id: string) => void;
  collections: CollectionOption[];
  onAddPaper: () => void;
  onOpenMacros: () => void;
  onOpenSettings: () => void;
}

export default function Header({
  searchQuery,
  onSearchChange,
  serviceFilter,
  onServiceFilterChange,
  services,
  sortOption,
  onSortChange,
  viewMode,
  onViewModeChange,
  searchMode,
  onSearchModeChange,
  semanticAvailable,
  dateFrom,
  dateTo,
  onDateFromChange,
  onDateToChange,
  collectionFilter,
  onCollectionFilterChange,
  collections,
  onAddPaper,
  onOpenMacros,
  onOpenSettings,
}: HeaderProps) {
  const [showFilters, setShowFilters] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  const activeFilterCount =
    (serviceFilter ? 1 : 0) + (dateFrom || dateTo ? 1 : 0) + (collectionFilter ? 1 : 0);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setShowFilters(false);
      }
    }
    if (showFilters) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showFilters]);

  const clearFilters = () => {
    onServiceFilterChange('');
    onDateFromChange('');
    onDateToChange('');
    onCollectionFilterChange('');
  };

  return (
    <header className="sticky top-0 z-40 bg-white/80 dark:bg-gray-900/80 backdrop-blur-lg border-b border-gray-200 dark:border-gray-700">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <h1 className="text-xl font-bold text-gray-900 dark:text-white tracking-tight">
            PaperVault
          </h1>

          <div className="flex items-center gap-3">
            {/* Search with mode toggle */}
            <div className="relative flex items-center">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              <input
                type="text"
                placeholder={searchMode === 'semantic' ? 'Semantic search...' : 'Search papers...'}
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className={`pl-9 pr-4 py-2 w-64 text-sm border rounded-l-lg bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all duration-200 ${
                  searchMode === 'semantic'
                    ? 'border-purple-300 dark:border-purple-600'
                    : 'border-gray-300 dark:border-gray-600'
                }`}
              />
              <button
                onClick={() => onSearchModeChange(searchMode === 'keyword' ? 'semantic' : 'keyword')}
                className={`px-2.5 py-2 border border-l-0 rounded-r-lg text-sm font-medium transition-colors duration-200 flex items-center gap-1.5 ${
                  searchMode === 'semantic'
                    ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-600'
                    : 'bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
                title={
                  searchMode === 'semantic'
                    ? 'Semantic search active (click for keyword)'
                    : 'Keyword search (click for semantic)'
                }
              >
                <SparklesIcon className="h-4 w-4" />
                {searchMode === 'semantic' && (
                  <span className="text-xs hidden sm:inline">AI</span>
                )}
              </button>
              {searchMode === 'semantic' && !semanticAvailable && (
                <span className="absolute -bottom-5 left-0 text-xs text-amber-600 dark:text-amber-400 whitespace-nowrap">
                  Semantic service unavailable, using keyword
                </span>
              )}
            </div>

            {/* Filters button + dropdown */}
            <div className="relative" ref={filterRef}>
              <button
                onClick={() => setShowFilters(!showFilters)}
                className={`px-3 py-2 text-sm border rounded-lg flex items-center gap-1.5 transition-colors duration-200 ${
                  activeFilterCount > 0
                    ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 border-primary-300 dark:border-primary-600'
                    : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
              >
                <FunnelIcon className="h-4 w-4" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="ml-0.5 inline-flex items-center justify-center w-5 h-5 text-xs font-bold rounded-full bg-primary-600 text-white">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {showFilters && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg p-4 space-y-4 z-50">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Filters</h3>
                    {activeFilterCount > 0 && (
                      <button
                        onClick={clearFilters}
                        className="text-xs text-gray-500 hover:text-red-500 dark:text-gray-400 dark:hover:text-red-400 flex items-center gap-1"
                      >
                        <XMarkIcon className="h-3 w-3" />
                        Clear all
                      </button>
                    )}
                  </div>

                  {/* Service */}
                  <div>
                    <label className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 block">
                      Service
                    </label>
                    <select
                      value={serviceFilter}
                      onChange={(e) => onServiceFilterChange(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="">All Services</option>
                      {services.map((service) => (
                        <option key={service} value={service}>
                          {service}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Collection */}
                  <div>
                    <label className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 block">
                      Collection
                    </label>
                    <select
                      value={collectionFilter}
                      onChange={(e) => onCollectionFilterChange(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    >
                      <option value="">All Collections</option>
                      {collections.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Date range */}
                  <div>
                    <label className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1 block">
                      Date range
                    </label>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                      <input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => onDateFromChange(e.target.value)}
                        className="w-full min-w-0 px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                      <span className="text-xs text-gray-400">to</span>
                      <input
                        type="date"
                        value={dateTo}
                        onChange={(e) => onDateToChange(e.target.value)}
                        className="w-full min-w-0 px-2 py-1.5 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sort */}
            <select
              value={sortOption}
              onChange={(e) => onSortChange(e.target.value as SortOption)}
              className="px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            >
              <option value="date-desc">Newest First</option>
              <option value="date-asc">Oldest First</option>
              <option value="title-asc">Title A-Z</option>
              <option value="title-desc">Title Z-A</option>
              <option value="service">Service</option>
            </select>

            {/* View toggle */}
            <div className="flex items-center border border-gray-300 dark:border-gray-600 rounded-lg overflow-hidden">
              <button
                onClick={() => onViewModeChange('card')}
                className={`p-2 transition-colors duration-200 ${
                  viewMode === 'card'
                    ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                    : 'bg-gray-50 dark:bg-gray-800 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
                title="Card View"
              >
                <Squares2X2Icon className="h-4 w-4" />
              </button>
              <button
                onClick={() => onViewModeChange('table')}
                className={`p-2 transition-colors duration-200 ${
                  viewMode === 'table'
                    ? 'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300'
                    : 'bg-gray-50 dark:bg-gray-800 text-gray-500 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
                title="Table View"
              >
                <TableCellsIcon className="h-4 w-4" />
              </button>
            </div>

            {/* Add Paper */}
            <button onClick={onAddPaper} className="btn-primary text-sm">
              <PlusIcon className="h-4 w-4" />
              <span className="hidden sm:inline">Add Paper</span>
            </button>

            {/* Macros */}
            <button
              onClick={onOpenMacros}
              className="p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors duration-200"
              title="Macros"
            >
              <CommandLineIcon className="h-5 w-5" />
            </button>

            {/* Settings */}
            <button
              onClick={onOpenSettings}
              className="p-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors duration-200"
              title="Settings"
            >
              <Cog6ToothIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
