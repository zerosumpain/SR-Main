/** Props a test can change under a mounted page. */
export class Props {
  data = $state.raw<unknown>(null);
  constructor(data: unknown) {
    this.data = data;
  }
}
