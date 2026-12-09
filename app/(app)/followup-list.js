import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { FollowupBoard } from '../../src/views/FollowupBoard';

// Follow-ups opened from a number, insight, report row or notification (bucket, owner, type).
export default function FollowupList() {
  const { title, bucket, owner, type } = useLocalSearchParams();
  const s = (v) => (typeof v === 'string' && v ? v : undefined);
  return <FollowupBoard back title={s(title) || 'Follow-ups'} initial={{ bucket: s(bucket), owner: s(owner), type: s(type) }} />;
}
