# Write your MySQL query statement below
select name as Customers
from customers c left join orders o
on c.id = o.customerID
where o.id is null