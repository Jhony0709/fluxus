// The matcher that setUpTests() of Reanimated adds to Jest.
declare namespace jest {
  interface Matchers<R> {
    toHaveAnimatedStyle(style: object): R;
  }
}
