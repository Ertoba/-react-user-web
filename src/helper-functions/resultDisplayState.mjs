export const resultDisplayState = ({ isLoading, isError, count = 0 }) => {
  if (isLoading) return "loading";
  if (isError) return "error";
  return count > 0 ? "ready" : "empty";
};
