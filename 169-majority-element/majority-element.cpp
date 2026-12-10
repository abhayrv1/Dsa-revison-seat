class Solution {
public:
    int majorityElement(vector<int>& nums) {
        int n = nums.size() /2;

        unordered_map<int , int> mp;

        for(auto num : nums){
            mp[num]++;
        }

        for(auto it = mp.begin();  it != mp.end(); it++){
            if(it->second > n){
                return it->first;
            }
        }

        return 0;
        
    }
};