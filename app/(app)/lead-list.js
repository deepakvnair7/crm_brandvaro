import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { LeadBrowser } from '../../src/views/LeadBrowser';

// A filtered lead list opened from a number, chart, insight, report row or notification.
// The filters arrive as route params and are exactly the server filters behind that number.
export default function LeadList() {
  const { title, ...filters } = useLocalSearchParams();
  const initial = Object.fromEntries(Object.entries(filters).filter(([, v]) => typeof v === 'string' && v !== ''));
  return <LeadBrowser back title={typeof title === 'string' && title ? title : 'Leads'} initial={initial} />;
}
