import { describe, expect, it } from 'vitest';
import { scoreAnswers } from './score.js';

describe('scoreAnswers', () => {
  const questions = [
    { correctAnswer: 'a', difficulty: 'easy' },
    { correctAnswer: 'b', difficulty: 'medium' },
    { correctAnswer: 'c', difficulty: 'hard' },
  ];

  it('weights points by difficulty', () => {
    expect(scoreAnswers(questions, ['a', 'b', 'c'])).toEqual({
      marks: [true, true, true],
      points: 6,
      correctCount: 3,
    });
  });

  it('gives nothing for wrong or skipped answers', () => {
    expect(scoreAnswers(questions, ['x', null, 'c'])).toEqual({
      marks: [false, false, true],
      points: 3,
      correctCount: 1,
    });
  });
});
