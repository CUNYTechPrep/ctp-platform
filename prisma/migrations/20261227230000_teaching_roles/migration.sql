-- On their own, because a new value can't be used in the transaction that adds it.
ALTER TYPE "Role" ADD VALUE 'INSTRUCTOR';
ALTER TYPE "Role" ADD VALUE 'TA';
