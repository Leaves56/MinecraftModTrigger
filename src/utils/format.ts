export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(dateString);
}

export function getLoaderTypeColor(loaderType: string): string {
  switch (loaderType.toLowerCase()) {
    case 'fabric':
      return '#E84C3D';
    case 'forge':
      return '#FFA500';
    case 'neoforge':
      return '#7B68EE';
    case 'quilt':
      return '#9370DB';
    default:
      return '#6B7280';
  }
}

export function getStatusColor(status: string): string {
  switch (status.toLowerCase()) {
    case 'validated':
      return '#10B981';
    case 'monitoring':
      return '#3B82F6';
    case 'detected':
      return '#8B5CF6';
    case 'error':
      return '#EF4444';
    default:
      return '#6B7280';
  }
}

export function getStatusIcon(status: string): string {
  switch (status.toLowerCase()) {
    case 'validated':
      return '✓';
    case 'monitoring':
      return '👁';
    case 'detected':
      return '🔔';
    case 'error':
      return '✗';
    default:
      return '?';
  }
}

export function truncateString(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str;
  return str.substring(0, maxLength - 3) + '...';
}