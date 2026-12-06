// Pagination commune : ?page=&size= (cahier des charges III.6).
import { z } from 'zod';

export const paginationQuery = {
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
};

export const pageArgs = ({ page = 1, size = 20 } = {}) => ({ skip: (page - 1) * size, take: size });

export const paginated = (items, total, { page = 1, size = 20 } = {}) => ({
  items,
  pagination: { page, size, total, totalPages: Math.ceil(total / size) },
});

// Filtre de periode commun (?from=&to=, dates ISO) applique a createdAt.
export const periodQuery = {
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
};

export const periodWhere = ({ from, to } = {}) =>
  from || to ? { createdAt: { ...(from && { gte: from }), ...(to && { lte: to }) } } : {};
