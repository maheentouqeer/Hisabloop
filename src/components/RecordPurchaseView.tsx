import React from 'react';
import { StockEntryForm } from './StockEntryForm.tsx';

/** Buying goods to sell: adds to stock and sets their average cost. */
export const RecordPurchaseView: React.FC = () => <StockEntryForm kind="purchase" />;
