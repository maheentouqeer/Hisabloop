import React from 'react';
import { StockEntryForm } from './StockEntryForm.tsx';

/** A sale is always picked from stock, so its cost and profit are known. */
export const RecordSaleView: React.FC = () => <StockEntryForm kind="sale" />;
