import { describe, expect, it } from 'vitest';
import { hasGraphQlErrors, isNoisyNetworkRequest } from '../noise-filter.js';

const gql = (body: string) => ({ url: 'https://a.test/gql', status: 200, responseBody: body });

describe('GraphQL hata tespiti — tek istek ve batch (dizi) yanıtları', () => {
  it('pozitif: 200 içinde errors[] dönen tek yanıt gürültü değildir', () => {
    expect(isNoisyNetworkRequest(gql('{"errors":[{"message":"x"}]}'))).toBe(false);
  });

  it('pozitif: batch (dizi) yanıtın herhangi bir elemanında errors[] varsa gürültü değildir', () => {
    expect(isNoisyNetworkRequest(gql('[{"data":{}},{"errors":[{"message":"x"}]}]'))).toBe(false);
    expect(hasGraphQlErrors('[{"errors":[{"message":"x"}]}]')).toBe(true);
  });

  it('negatif: errors yok, boş errors[] veya bozuk JSON hata sayılmaz', () => {
    expect(hasGraphQlErrors('[{"data":{}},{"data":{"a":1}}]')).toBe(false);
    expect(hasGraphQlErrors('{"errors":[]}')).toBe(false);
    expect(hasGraphQlErrors('[{"errors":')).toBe(false);
    expect(hasGraphQlErrors(undefined)).toBe(false);
    expect(hasGraphQlErrors('plain text')).toBe(false);
    expect(isNoisyNetworkRequest(gql('[{"data":{}}]'))).toBe(true);
  });
});
